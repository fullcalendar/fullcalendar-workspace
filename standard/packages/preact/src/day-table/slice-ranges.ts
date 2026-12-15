import { DateRange, intersectRanges } from '../datelib/date-range'
import { Duration } from '../datelib/duration'
import { TimeZone } from '../datelib/time-zone'
import { EventStore, createEmptyEventStore } from '../events/event-store'
import { EventDef, EventDefHash } from '../events/event-def'
import { EventInstanceHash } from '../events/event-instance'
import { DateSpan } from '../events/date-span'
import { EventUiBases } from '../events/event-ui'
import { EventRangeProps, EventRenderRange, sliceEventStore } from '../event-segs/event-ranges'
import { EventInteractionState } from '../interactions/event-interaction-state'
import { SlicedEventInteraction } from '../interactions/event-interaction-state'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { CalendarContext } from '../context/CalendarContext'
import { DayGridRange, buildDayGridRanges } from './day-grid-range'
import { TimeGridRange } from './time-grid-range'
import {
  buildBusinessHourRanges,
  buildFraming,
  sliceDateSpanToSegs,
  sliceEventRangesToSegs,
} from '../event-segs/slicing'
import { DayCol } from './model'
import { DaySeries } from './day-series'
import { DayTableLane, isDefInLane } from './lanes'

/*
Slicing a day table's props into its date coordinates (the model's daySeries and dayCols), for one lane.
The resource views slice each resource's part with these, then put the segs onto their columns
(premium resource-day-table). Built on the slicing functions the timeline uses too
(event-segs/slicing.ts)
*/

export type DayTableRange = DayGridRange | TimeGridRange
export type DayTableSeg = DayTableRange & EventRangeProps

export interface DayTableEventSegs {
  fg: DayTableSeg[]
  bg: DayTableSeg[]
}

const EMPTY_EVENT_STORE = createEmptyEventStore()

// the lane's events: foreground and background, in store order, inverse complements last
export function sliceDayTableEvents(
  eventStore: EventStore,
  eventUiBases: EventUiBases,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  zone: TimeZone,
): DayTableEventSegs {
  let framing = buildFraming(dateProfile, Boolean(nextDayThreshold))

  if (!framing) {
    return { fg: [], bg: [] }
  }

  let laneStore = lane.allDayFilter
    ? filterEventStore(eventStore, (def) => isDefInLane(def, lane)) || EMPTY_EVENT_STORE
    : eventStore
  let rangeRes = sliceEventStore(laneStore, eventUiBases, framing, zone, nextDayThreshold)

  return {
    fg: sliceEventRanges(rangeRes.fg, daySeries, dayCols, lane),
    bg: sliceEventRanges(rangeRes.bg, daySeries, dayCols, lane),
  }
}

export function sliceDayTableBusinessHours(
  businessHours: EventStore | null,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  return sliceEventRanges(
    buildBusinessHourRanges(businessHours, buildFraming(dateProfile, Boolean(nextDayThreshold)), nextDayThreshold, context),
    daySeries, dayCols, lane,
  )
}

// fabricates the selection's event range (new ids): see sliceDateSpanToSegs
export function sliceDayTableDateSelection(
  dateSelection: DateSpan | null,
  eventUiBases: EventUiBases,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): DayTableSeg[] {
  return sliceDateSpanToSegs(
    dateSelection, buildFraming(dateProfile, Boolean(nextDayThreshold)), eventUiBases, context,
    (range) => sliceRangeToCoords(range, daySeries, dayCols, lane),
  )
}

/*
The part of a drag or resize whose defs pass `testDef` (null: all): segs from the mutated events whose
MUTATED def passes, and the affected instances whose AFFECTED def does. null when neither has one.
TimeGrid's lanes test that the def is in the lane; the resource views, also that it's in the resource
*/
export function sliceDayTableInteraction(
  interaction: EventInteractionState | null,
  testDef: ((def: EventDef) => boolean) | null,
  eventUiBases: EventUiBases,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  zone: TimeZone,
): SlicedEventInteraction<DayTableRange> | null {
  let framing = buildFraming(dateProfile, Boolean(nextDayThreshold))

  if (!interaction || !framing) {
    return null
  }

  let affectedEvents = interaction.affectedEvents
  let mutatedEvents = interaction.mutatedEvents

  if (testDef) {
    let affectedSubset = filterEventStore(affectedEvents, testDef)
    let mutatedSubset = filterEventStore(mutatedEvents, testDef)

    if (!affectedSubset && !mutatedSubset) {
      return null
    }

    affectedEvents = affectedSubset || EMPTY_EVENT_STORE
    mutatedEvents = mutatedSubset || EMPTY_EVENT_STORE
  }

  let { fg } = sliceEventStore(mutatedEvents, eventUiBases, framing, zone, nextDayThreshold)

  return {
    segs: sliceEventRanges(fg, daySeries, dayCols, lane),
    affectedInstances: affectedEvents.instances,
    isEvent: interaction.isEvent,
  }
}

// the defs passing the test and their instances. null if no def passes
function filterEventStore(eventStore: EventStore, testDef: (def: EventDef) => boolean): EventStore | null {
  let defs: EventDefHash = {}
  let instances: EventInstanceHash = {}
  let anyDefs = false

  for (let defId in eventStore.defs) {
    let def = eventStore.defs[defId]

    if (testDef(def)) {
      defs[defId] = def
      anyDefs = true
    }
  }

  if (!anyDefs) {
    return null
  }

  for (let instanceId in eventStore.instances) {
    let instance = eventStore.instances[instanceId]

    if (defs[instance.defId]) {
      instances[instanceId] = instance
    }
  }

  return { defs, instances }
}

// date coordinates
// -------------------------------------------------------------------------------------------------

function sliceEventRanges(
  eventRanges: EventRenderRange[],
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
): DayTableSeg[] {
  return sliceEventRangesToSegs(
    eventRanges,
    (range) => sliceRangeToCoords(range, daySeries, dayCols, lane),
    lane.kind === 'dayGrid',
  ) as DayTableSeg[]
}

export function sliceRangeToCoords(
  range: DateRange,
  daySeries: DaySeries,
  dayCols: DayCol[],
  lane: DayTableLane,
): DayTableRange[] {
  if (lane.kind === 'dayGrid') {
    // rows and column-in-row coordinates: the divisor is the dates per row
    return buildDayGridRanges(daySeries.sliceRange(range), dayCols.length)
  }

  let segs: TimeGridRange[] = []

  for (let col = 0; col < dayCols.length; col += 1) {
    let segRange = intersectRanges(range, dayCols[col].range)

    if (segRange) {
      segs.push({
        startDate: segRange.start,
        endDate: segRange.end,
        isStart: segRange.start === range.start,
        isEnd: segRange.end === range.end,
        col,
      })
    }
  }

  return segs
}
