import { DateRange, intersectRanges } from '../datelib/date-range'
import { DateValueRange, convertRange, toZonedRange } from '../datelib/date-value'
import { Duration } from '../datelib/duration'
import { TimeZone } from '../datelib/time-zone'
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
  sliceRange: (range: any, event: EventRenderRange) => R[], // of the axis's kind
  forceDayIfListItem: boolean,
): (R & EventRangeProps)[] {
  let segs: (R & EventRangeProps)[] = []

  for (let eventRange of eventRanges) {
    let dateRange: unknown = eventRange.range

    if (forceDayIfListItem && eventRange.kind === 'plain' && eventRange.ui.display === 'list-item') {
      dateRange = {
        start: eventRange.range.start,
        end: addDays(eventRange.range.start, 1),
      }
    }

    for (let seg of sliceRange(dateRange, eventRange) as any[]) {
      seg.eventRange = eventRange
      seg.isStart = eventRange.isStart && seg.isStart
      seg.isEnd = eventRange.isEnd && seg.isEnd
      segs.push(seg)
    }
  }

  return segs
}

// business hours as background event ranges in the framing range
export function buildBusinessHourRanges(
  businessHours: EventStore | null,
  framing: DateValueRange,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
): EventRenderRange[] {
  if (!businessHours || !framing) {
    return []
  }

  let { zone } = context.dateEnv

  return sliceEventStore(
    expandRecurring(businessHours, framing, context),
    EMPTY_EVENT_UI_BASES,
    framing,
    zone,
    nextDayThreshold,
  ).bg
}

/*
A date span (the selection) clipped to the framing range, as segs of one fabricated event range. The
range has new ids, so this must only rerun when its inputs change: the instance id keys the select mirror
*/
export function sliceDateSpanToSegs<R>(
  dateSpan: DateSpan | null,
  framing: DateValueRange,
  eventUiBases: EventUiBases,
  context: CalendarContext,
  sliceRange: (range: any) => R[], // of the axis's kind
): (R & EventRangeProps)[] {
  let dates = dateSpan && framing && convertRange(dateSpan, framing.kind, context.dateEnv.zone)
  let range = dates && intersectRanges(dates.range as DateRange, framing.range as DateRange)

  if (!range) {
    return []
  }

  let eventRange = fabricateEventRange(dateSpan, { ...dates, range } as DateValueRange, eventUiBases, context)
  let segs = sliceRange(range) as (R & EventRangeProps)[]

  for (let seg of segs) {
    seg.eventRange = eventRange
  }

  return segs
}

/*
What a view slices events to: the active range, as moments if its axis is one of moments. Null when
there's no active range, such as for a multiMonth month entirely outside validRange (#8134): nothing
is sliced into it
*/
export function buildFraming(
  dateProfile: DateProfile,
  isComponentAllDay: boolean,
  zone?: TimeZone, // for an axis of moments
): DateValueRange | null {
  let range = computeActiveRange(dateProfile, isComponentAllDay)
  let dates: DateValueRange = { kind: 'plain', range }

  return !range ? null : zone ? { kind: 'zoned', range: toZonedRange(dates, zone) } : dates
}

/*
for incorporating slotMinTime/slotMaxTime if appropriate
TODO: should be part of DateProfile!
TimelineDateProfile already does this btw
*/
export function computeActiveRange(dateProfile: DateProfile, isComponentAllDay: boolean): DateRange | null {
  const range = dateProfile.activeDayRange || dateProfile.activeRange

  if (!range || isComponentAllDay) {
    return range
  }

  return {
    start: addMs(range.start, dateProfile.slotMinTime.milliseconds),
    end: addMs(range.end, dateProfile.slotMaxTime.milliseconds - 864e5), // 864e5 = ms in a day
  }
}
