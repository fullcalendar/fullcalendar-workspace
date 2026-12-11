import { DateRange, intersectRanges } from '../datelib/date-range'
import { Duration } from '../datelib/duration'
import { addMs, addDays } from '../datelib/marker'
import { EventStore } from '../events/event-store'
import { EMPTY_EVENT_UI_BASES, EventUiBases } from '../events/event-ui'
import { sliceEventStore, EventRenderRange, EventRangeProps } from './event-ranges'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { SlicedEventInteraction, EventInteractionState } from '../interactions/event-interaction-state'
import { DateSpan, fabricateEventRange } from '../events/date-span'
import { CalendarContext } from '../context/CalendarContext'
import { expandRecurring } from '../events/recurring-event'

// what a view slices into its coordinates
export interface SliceableProps {
  dateSelection: DateSpan
  businessHours: EventStore
  eventStore: EventStore
  eventDrag: EventInteractionState | null
  eventResize: EventInteractionState | null
  eventSelection: string
  eventUiBases: EventUiBases
}

// a view's props sliced into its coordinates (R)
export interface SlicedProps<R> {
  fgEventSegs: (R & EventRangeProps)[]
  bgEventSegs: (R & EventRangeProps)[]
  businessHourSegs: (R & EventRangeProps)[]
  dateSelectionSegs: (R & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<R> | null
  eventResize: SlicedEventInteraction<R> | null
  eventSelection: string
}

// what a view splits by key, such as by resource (premium ResourceSplitter), and what validation checks
export interface SplittableProps {
  businessHours: EventStore | null // is this really allowed to be null?
  dateSelection: DateSpan | null
  eventStore: EventStore
  eventUiBases: EventUiBases
  eventDrag: EventInteractionState | null
  eventResize: EventInteractionState | null
  eventSelection: string
}

// Slicing functions, for the day table and the timeline (premium)
// -------------------------------------------------------------------------------------------------

/*
Event ranges as segs: each range sliced into coordinates, its isStart/isEnd AND-ed into the segs'.
`forceDayIfListItem`: multi-day events force-displayed as list-items take up only one day
*/
export function sliceEventRangesToSegs<R>(
  eventRanges: EventRenderRange[],
  sliceRange: (range: DateRange) => R[],
  forceDayIfListItem: boolean,
): (R & EventRangeProps)[] {
  let segs: (R & EventRangeProps)[] = []

  for (let eventRange of eventRanges) {
    let dateRange: DateRange = eventRange.range

    if (forceDayIfListItem && eventRange.ui.display === 'list-item') {
      dateRange = {
        start: dateRange.start,
        end: addDays(dateRange.start, 1),
      }
    }

    for (let seg of sliceRange(dateRange) as any[]) {
      seg.eventRange = eventRange
      seg.isStart = eventRange.isStart && seg.isStart
      seg.isEnd = eventRange.isEnd && seg.isEnd
      segs.push(seg)
    }
  }

  return segs
}

// business hours as background event ranges in the active range
export function buildBusinessHourRanges(
  businessHours: EventStore | null,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): EventRenderRange[] {
  if (!businessHours) {
    return []
  }

  let framingRange = computeActiveRange(dateProfile, Boolean(nextDayThreshold))

  return sliceEventStore(
    expandRecurring(businessHours, framingRange, context),
    EMPTY_EVENT_UI_BASES,
    framingRange,
    nextDayThreshold,
  ).bg
}

// a drag's or resize's mirror ranges
export function sliceMutatedRanges(
  mutatedEvents: EventStore,
  eventUiBases: EventUiBases,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
): EventRenderRange[] {
  return sliceEventStore(
    mutatedEvents,
    eventUiBases,
    computeActiveRange(dateProfile, Boolean(nextDayThreshold)),
    nextDayThreshold,
  ).fg
}

/*
A date span (the selection) clipped to the active range, as segs of one fabricated event range. The
range has new ids, so this must only rerun when its inputs change: the instance id keys the select mirror
*/
export function sliceDateSpanToSegs<R>(
  dateSpan: DateSpan | null,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
  eventUiBases: EventUiBases,
  context: CalendarContext,
  intersect: (dateSpan: DateSpan, activeRange: DateRange) => DateSpan | null,
  sliceSpan: (dateSpan: DateSpan) => R[],
): (R & EventRangeProps)[] {
  let slicedDateSpan = dateSpan && intersect(dateSpan, computeActiveRange(dateProfile, Boolean(nextDayThreshold)))

  if (!slicedDateSpan) {
    return []
  }

  let eventRange = fabricateEventRange(slicedDateSpan, eventUiBases, context)
  let segs = sliceSpan(slicedDateSpan) as (R & EventRangeProps)[]

  for (let seg of segs) {
    seg.eventRange = eventRange
  }

  return segs
}

export function intersectDateSpan(dateSpan: DateSpan, activeRange: DateRange): DateSpan | null {
  const activeDateSpanRange = intersectRanges(dateSpan.range, activeRange)

  if (activeDateSpanRange) {
    const slicedDateSpan = { ...dateSpan, range: activeDateSpanRange }

    if (activeDateSpanRange.start.valueOf() !== dateSpan.range.start.valueOf()) {
      delete slicedDateSpan.instantStartMs
    }
    if (activeDateSpanRange.end.valueOf() !== dateSpan.range.end.valueOf()) {
      delete slicedDateSpan.instantEndMs
    }

    return slicedDateSpan
  }

  return null
}

/*
for incorporating slotMinTime/slotMaxTime if appropriate
TODO: should be part of DateProfile!
TimelineDateProfile already does this btw
*/
export function computeActiveRange(dateProfile: DateProfile, isComponentAllDay: boolean): DateRange {
  let range = dateProfile.activeRange

  if (isComponentAllDay) {
    return range
  }

  return {
    start: addMs(range.start, dateProfile.slotMinTime.milliseconds),
    end: addMs(range.end, dateProfile.slotMaxTime.milliseconds - 864e5), // 864e5 = ms in a day
  }
}
