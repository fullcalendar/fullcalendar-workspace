import { markersEqual, wallClockMs, markerKey } from '../datelib/marker'
import { EventDef, EventDefHash } from '../events/event-def'
import { buildEventInstanceRange, EventInstanceRange } from '../events/event-instance'
import { EventTuple } from '../events/event-parse'
import { EventStore } from '../events/event-store'
import { DateRange, invertRanges, intersectRanges } from '../datelib/date-range'
import { Duration } from '../datelib/duration'
import { compareByFieldSpecs, OrderSpec } from '../util/field-specs'
import { computeVisibleDayRange } from '../util/date'
import { EventImpl } from '../api/EventImpl'
import { EventUi, EventUiBases, combineEventUis } from '../events/event-ui'
import { mapHash } from '../util/object'

/*
Events as render ranges: an event store sliced to a framing range (the three stages, with inverse
backgrounds), the event UIs compiled per def, and segs sorted by the event order
*/

export interface EventRenderRange extends EventTuple {
  ui: EventUi

  // a transformed version of eventInstance.range
  // if view renders whole-days, `range` is all-day
  // otherwise, `range` is timed (and may carry exact instants for unclipped edges)
  range: EventInstanceRange
  isStart: boolean
  isEnd: boolean
}

export interface EventRangeProps {
  eventRange: EventRenderRange
}

/*
An event store's ranges in a framing range, in three stages: every def first (its UI, and the
inverse-background groups), then the instances in store order, then the inverse complements, by group
then by def. Specifying nextDayThreshold signals that all-day ranges should be sliced.
*/
export function sliceEventStore(eventStore: EventStore, eventUiBases: EventUiBases, framingRange: DateRange, nextDayThreshold?: Duration) {
  let { defs, instances } = eventStore
  let uiByDefId: { [defId: string]: EventUi } = {}
  let inverseBgByGroupId: { [groupId: string]: DateRange[] } = {}
  let inverseBgByDefId: { [defId: string]: DateRange[] } = {}
  let defByGroupId: { [groupId: string]: EventDef } = {}
  let bg: EventRenderRange[] = []
  let fg: EventRenderRange[] = []

  for (let defId in defs) {
    let def = defs[defId]
    let ui = uiByDefId[defId] = compileEventUi(def, eventUiBases)

    if (ui.display === 'inverse-background') {
      if (def.groupId) {
        inverseBgByGroupId[def.groupId] = []

        if (!defByGroupId[def.groupId]) {
          defByGroupId[def.groupId] = def
        }
      } else {
        inverseBgByDefId[defId] = []
      }
    }
  }

  for (let instanceId in instances) {
    let instance = instances[instanceId]
    let def = defs[instance.defId]
    let ui = uiByDefId[def.defId]
    let origRange = instance.range

    let normalRange = (!def.allDay && nextDayThreshold) ?
      computeVisibleDayRange(origRange, nextDayThreshold) :
      origRange

    let slicedRange = intersectRanges(normalRange, framingRange)

    if (slicedRange) {
      if (ui.display === 'inverse-background') {
        if (def.groupId) {
          inverseBgByGroupId[def.groupId].push(slicedRange)
        } else {
          inverseBgByDefId[instance.defId].push(slicedRange)
        }
      } else if (ui.display !== 'none') {
        (ui.display === 'background' ? bg : fg).push({
          def,
          ui,
          instance,
          range: buildSlicedEventRange(origRange, normalRange, slicedRange),
          isStart: normalRange.start && markersEqual(normalRange.start, slicedRange.start),
          isEnd: normalRange.end && markersEqual(normalRange.end, slicedRange.end),
        })
      }
    }
  }

  for (let groupId in inverseBgByGroupId) { // BY GROUP
    let def = defByGroupId[groupId]

    for (let invertedRange of invertRanges(inverseBgByGroupId[groupId], framingRange)) {
      bg.push({ def, ui: uiByDefId[def.defId], instance: null, range: invertedRange, isStart: false, isEnd: false })
    }
  }

  for (let defId in inverseBgByDefId) {
    for (let invertedRange of invertRanges(inverseBgByDefId[defId], framingRange)) {
      bg.push({ def: defs[defId], ui: uiByDefId[defId], instance: null, range: invertedRange, isStart: false, isEnd: false })
    }
  }

  return { bg, fg }
}

/*
Carries instant fields from the original event range onto the sliced range, per-edge, only
for edges that were not clipped by the framing range. Only applies when the range was not
day-normalized (normalRange === origRange, i.e. timed events not subject to nextDayThreshold).
*/
function buildSlicedEventRange(
  origRange: EventInstanceRange,
  normalRange: DateRange,
  slicedRange: DateRange,
): EventInstanceRange {
  if (normalRange !== origRange) {
    return slicedRange
  }

  return buildEventInstanceRange(
    slicedRange.start,
    slicedRange.end,
    markersEqual(slicedRange.start, origRange.start) ? origRange.instantStartMs : undefined,
    markersEqual(slicedRange.end, origRange.end) ? origRange.instantEndMs : undefined,
  )
}

export function hasBgRendering(def: EventDef) {
  return def.ui.display === 'background' || def.ui.display === 'inverse-background'
}

// event ui computation

export function compileEventUis(eventDefs: EventDefHash, eventUiBases: EventUiBases) {
  return mapHash(eventDefs, (eventDef: EventDef) => compileEventUi(eventDef, eventUiBases))
}

/*
I wish we didn't need to deal with inheritance of all properties all together
I wish you could resolve just eventDisplay first, then the others

Lowest to highest. A resource's UI comes in as sectionUi in resource views, below the source's, but as
getExtraUi in views without resources, above it. The documented order puts it above the source everywhere;
this keeps the existing behavior until a release that can change it.
*/
export function compileEventUi(eventDef: EventDef, eventUiBases: EventUiBases) {
  const uis: EventUi[] = [eventUiBases.base]
  const sourceUi = eventUiBases.bySource[eventDef.sourceId]
  const extraUi = eventUiBases.getExtraUi?.(eventDef)

  if (eventUiBases.sectionUi) {
    uis.push(eventUiBases.sectionUi)
  }

  if (sourceUi) {
    uis.push(sourceUi)
  }

  if (extraUi) {
    uis.push(extraUi)
  }

  uis.push(eventDef.ui)

  return combineEventUis(uis)
}

export function sortEventSegs<S extends EventRangeProps>(segs: S[], eventOrderSpecs: OrderSpec<EventImpl>[]): S[] {
  let objs = segs.map(buildSegCompareObj)

  objs.sort((obj0, obj1) => compareByFieldSpecs(obj0, obj1, eventOrderSpecs as any)) // !!!

  return objs.map((c) => c._seg)
}

// returns a object with all primitive props that can be compared
export function buildSegCompareObj<S extends EventRangeProps>(seg: S) {
  let { eventRange } = seg
  let eventDef = eventRange.def
  let range = eventRange.instance ? eventRange.instance.range : eventRange.range
  let start = range.start ? wallClockMs(range.start) : 0 // TODO: better support for open-range events
  let end = range.end ? wallClockMs(range.end) : 0 // "

  return {
    ...eventDef.extendedProps,
    ...eventDef,
    id: eventDef.publicId,
    start,
    end,
    duration: end - start,
    allDay: Number(eventDef.allDay),
    _seg: seg, // for later retrieval
  }
}

export function buildEventRangeKey(eventRange: EventRenderRange) {
  return eventRange.instance
    ? eventRange.instance.instanceId
    : `${eventRange.def.defId}:${markerKey(eventRange.range.start)}`
  // inverse-background events don't have specific instances. TODO: better solution
}
