import { PlainMs, markerKey, addDays } from '../datelib/marker'
import { EventDef, EventDefHash } from '../events/event-def'
import { getEventDates } from '../events/event-instance'
import { EventTuple } from '../events/event-parse'
import { EventStore } from '../events/event-store'
import { invertRanges, intersectRanges } from '../datelib/date-range'
import { DateValueRange, ZonedRange, convertRange, toPlainRange, toZonedRange } from '../datelib/date-value'
import { TimeZone } from '../datelib/time-zone'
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

// its dates are the event's, clipped to the view, of the kind of the view's axis. If the view renders whole
// days, they're all-day
export type EventRenderRange = EventTuple & DateValueRange & {
  ui: EventUi
  isStart: boolean
  isEnd: boolean
}

export interface EventRangeProps {
  eventRange: EventRenderRange
}

// the ranges below are all of the axis's kind, whichever it is
type GenericRange = { start: PlainMs, end: PlainMs }
type GenericDates = { kind: any, range: GenericRange }

/*
An event store's ranges in a framing range, in three stages: every def first (its UI, and the
inverse-background groups), then the instances in store order, then the inverse complements, by group
then by def. The framing range is of the axis's kind. Specifying nextDayThreshold signals that all-day
ranges should be sliced.
*/
export function sliceEventStore(
  eventStore: EventStore,
  eventUiBases: EventUiBases,
  framing: DateValueRange | null,
  zone: TimeZone,
  nextDayThreshold?: Duration,
  timedWindow?: GenericRange, // extra hours on a date axis, in plain time
): { bg: EventRenderRange[], fg: EventRenderRange[] } {
  if (!framing?.range) {
    return { bg: [], fg: [] }
  }
  let { kind, range: framingRange } = framing as GenericDates
  let { defs, instances } = eventStore
  let uiByDefId: { [defId: string]: EventUi } = {}
  let inverseBgByGroupId: { [groupId: string]: GenericRange[] } = {}
  let inverseBgByDefId: { [defId: string]: GenericRange[] } = {}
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

  // With a threshold, timed events are already projected onto civil days before clipping.
  const timedFrame = !nextDayThreshold && timedWindow ? timedWindow : framingRange

  for (let instanceId in instances) {
    let instance = instances[instanceId]
    let def = defs[instance.defId]
    let ui = uiByDefId[def.defId]
    let { range: normalRange } = convertRange(getEventDates(def, instance), kind, zone) as GenericDates

    const window = !def.allDay && timedWindow
    const actual = normalRange
    if (!def.allDay && nextDayThreshold) {
      normalRange = computeVisibleDayRange(actual, nextDayThreshold) as GenericRange
      if (window) {
        if (!intersectRanges(actual, window)) {
          continue
        }
        // Extra hours belong to their edge day even if the threshold would hide it.
        if (window.start < framingRange.start && actual.start < framingRange.start) {
          normalRange.start = framingRange.start
          normalRange.end = Math.max(normalRange.end, addDays(framingRange.start, 1)) as PlainMs
        }
        if (window.end > framingRange.end && actual.end > framingRange.end) {
          normalRange.end = framingRange.end
          normalRange.start = Math.min(normalRange.start, addDays(framingRange.end, -1)) as PlainMs
        }
      }
    }

    const slicedRange = intersectRanges(normalRange, def.allDay ? framingRange : timedFrame)

    if (slicedRange) {
      if (ui.display === 'inverse-background') {
        // Invert the group in a single time scale regardless of definition order.
        // A whole edge day covers its overnight hours too.
        if (def.allDay && timedFrame !== framingRange) {
          if (slicedRange.start === framingRange.start) {
            slicedRange.start = timedFrame.start
          }
          if (slicedRange.end === framingRange.end) {
            slicedRange.end = timedFrame.end
          }
        }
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
          kind,
          range: slicedRange,
          isStart: normalRange.start === slicedRange.start && (!window || actual.start >= window.start),
          isEnd: normalRange.end === slicedRange.end
            && (!window || window.end <= framingRange.end || actual.end <= window.end),
        })
      }
    }
  }

  for (let groupId in inverseBgByGroupId) { // BY GROUP
    let def = defByGroupId[groupId]

    for (let invertedRange of invertRanges(inverseBgByGroupId[groupId], timedFrame)) {
      bg.push({ def, ui: uiByDefId[def.defId], instance: null, kind, range: invertedRange, isStart: false, isEnd: false })
    }
  }

  for (let defId in inverseBgByDefId) {
    for (let invertedRange of invertRanges(inverseBgByDefId[defId], timedFrame)) {
      bg.push({ def: defs[defId], ui: uiByDefId[defId], instance: null, kind, range: invertedRange, isStart: false, isEnd: false })
    }
  }

  return { bg, fg }
}

/*
An event range's moments. An edge the view didn't clip, or round to a day, is the event's own, which its
reading alone can't tell in an hour a clock change repeats
*/
export function getEventRangeMoments(eventRange: EventRenderRange, zone: TimeZone): ZonedRange {
  let { def, instance, range } = eventRange
  let { start, end } = toZonedRange(eventRange, zone)

  if (instance && eventRange.kind === 'plain') {
    let dates = getEventDates(def, instance)
    let plainRange = toPlainRange(dates, zone)
    let zonedRange = toZonedRange(dates, zone)

    start = range.start === plainRange.start ? zonedRange.start : start
    end = range.end === plainRange.end ? zonedRange.end : end
  }

  return { start, end }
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

export function sortEventSegs<S extends EventRangeProps>(segs: S[], eventOrderSpecs: OrderSpec<EventImpl>[], zone: TimeZone): S[] {
  let objs = segs.map((seg) => buildSegCompareObj(seg, zone))

  objs.sort((obj0, obj1) => compareByFieldSpecs(obj0, obj1, eventOrderSpecs as any)) // !!!

  return objs.map((c) => c._seg)
}

// returns a object with all primitive props that can be compared. `start` and `end` are the event's moments
export function buildSegCompareObj<S extends EventRangeProps>(seg: S, zone: TimeZone) {
  let { eventRange } = seg
  let { def, instance } = eventRange
  let { start, end } = toZonedRange(instance ? getEventDates(def, instance) : eventRange, zone)

  return {
    ...def.extendedProps,
    ...def,
    id: def.publicId,
    start,
    end,
    duration: end - start,
    allDay: Number(def.allDay),
    _seg: seg, // for later retrieval
  }
}

export function buildEventRangeKey(eventRange: EventRenderRange) {
  return eventRange.instance
    ? eventRange.instance.instanceId
    : `${eventRange.def.defId}:${markerKey(eventRange.range.start as PlainMs)}`
  // inverse-background events don't have specific instances. TODO: better solution
}
