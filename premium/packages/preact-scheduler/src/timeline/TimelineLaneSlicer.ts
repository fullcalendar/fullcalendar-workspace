import {
  DateRange, intersectRanges, addMs, DateProfile,
  DateProfileGenerator, DateEnv, DateMarker, DateSpan,
  CoordRange, EventInstanceRange, CalendarContext,
  EventStore, EventUiBases, EventInteractionState, EventRangeProps,
  SliceableProps, SlicedProps, SlicedEventInteraction,
  memoize, sliceEventStore, computeActiveRange, intersectDateSpan,
  sliceEventRangesToSegs, buildBusinessHourRanges, sliceMutatedRanges, sliceDateSpanToSegs,
  buildValidInstanceRange,
  getDateSpanInstantStartMs, getDateSpanInstantEndMs,
  getRangeInstantStartMs, getRangeInstantEndMs,
} from '@fullcalendar/preact/protected-api'
import { Duration, EventRenderRange } from '@fullcalendar/preact/public-api'
import { normalizeRange, isValidDate, TimelineDateProfile } from './timeline-date-profile'
import { getTimelineAxisStartMs, getTimelineAxisEndMs } from './timeline-time-axis'
import { computeDateSnapCoverage, computeMsSlotCoverage } from './slot-coverage'

export interface TimelineRange {
  // the point of this range is because it might be different than seg.eventRange.range
  // because the date might have been rounded to the start of a week or a month
  startDate: DateMarker
  endDate: DateMarker
  // Exact instants. Populated for ALL segs on timed axes (derived from the markers when the
  // source doesn't carry instants). Absent on whole-day axes.
  startMs?: number
  endMs?: number
  isStart: boolean
  isEnd: boolean
}

export type TimelineCoordRange = TimelineRange & CoordRange

// the timeline's axis. passed through the memoized slicers, so a change to any of it re-slices
type Axis = [
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
]

/*
Slices a timeline lane's props into the axis' coordinates, memoized per part. One per lane.
Timed axes (tDateProfile.timeAxis) slice in instant (epoch-ms) space so DST gaps/folds
position correctly. Whole-day axes slice in civil-marker space.
*/
export class TimelineLaneSlicer {
  private sliceBusinessHours = memoize(sliceBusinessHours)
  private sliceDateSelection = memoize(sliceDateSelection)
  private sliceEvents = memoize(sliceEvents)
  private sliceEventDrag = memoize(sliceInteraction)
  private sliceEventResize = memoize(sliceInteraction)

  sliceProps(
    props: SliceableProps,
    nextDayThreshold: Duration | null,
    context: CalendarContext,
    ...axis: Axis
  ): SlicedProps<TimelineRange> {
    let { eventUiBases } = props
    let eventSegs = this.sliceEvents(props.eventStore, eventUiBases, nextDayThreshold, ...axis)

    return {
      dateSelectionSegs: this.sliceDateSelection(props.dateSelection, nextDayThreshold, eventUiBases, context, ...axis),
      businessHourSegs: this.sliceBusinessHours(props.businessHours, nextDayThreshold, context, ...axis),
      fgEventSegs: eventSegs.fg,
      bgEventSegs: eventSegs.bg,
      eventDrag: this.sliceEventDrag(props.eventDrag, eventUiBases, nextDayThreshold, ...axis),
      eventResize: this.sliceEventResize(props.eventResize, eventUiBases, nextDayThreshold, ...axis),
      eventSelection: props.eventSelection,
    }
  }
}

type TimelineSeg = TimelineRange & EventRangeProps

function sliceBusinessHours(
  businessHours: EventStore,
  nextDayThreshold: Duration | null,
  context: CalendarContext,
  ...axis: Axis
): TimelineSeg[] {
  return sliceRanges(buildBusinessHourRanges(businessHours, axis[0], nextDayThreshold, context), axis)
}

function sliceEvents(
  eventStore: EventStore,
  eventUiBases: EventUiBases,
  nextDayThreshold: Duration | null,
  ...axis: Axis
): { bg: TimelineSeg[], fg: TimelineSeg[] } {
  if (!eventStore) {
    return { bg: [], fg: [] }
  }

  let rangeRes = sliceEventStore(
    eventStore,
    eventUiBases,
    computeActiveRange(axis[0], Boolean(nextDayThreshold)),
    nextDayThreshold,
  )

  return {
    bg: sliceRanges(rangeRes.bg, axis),
    fg: sliceRanges(rangeRes.fg, axis),
  }
}

function sliceInteraction(
  interaction: EventInteractionState | null,
  eventUiBases: EventUiBases,
  nextDayThreshold: Duration | null,
  ...axis: Axis
): SlicedEventInteraction<TimelineRange> | null {
  return interaction ? {
    segs: sliceRanges(sliceMutatedRanges(interaction.mutatedEvents, eventUiBases, axis[0], nextDayThreshold), axis),
    affectedInstances: interaction.affectedEvents.instances,
    isEvent: interaction.isEvent,
  } : null
}

function sliceDateSelection(
  dateSpan: DateSpan | null,
  nextDayThreshold: Duration | null,
  eventUiBases: EventUiBases,
  context: CalendarContext,
  ...axis: Axis
): TimelineSeg[] {
  return sliceDateSpanToSegs(
    dateSpan,
    axis[0],
    nextDayThreshold,
    eventUiBases,
    context,
    (span, activeRange) => intersectTimelineDateSpan(span, activeRange, ...axis),
    (span) => sliceTimelineDateSpan(span, ...axis),
  )
}

function sliceRanges(eventRanges: EventRenderRange[], axis: Axis): TimelineSeg[] {
  return sliceEventRangesToSegs(eventRanges, (range) => sliceTimelineRange(range, ...axis), false)
}

function intersectTimelineDateSpan(
  dateSpan: DateSpan,
  activeRange: DateRange,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): DateSpan | null {
  if (!tDateProfile.timeAxis) {
    return intersectDateSpan(dateSpan, activeRange)
  }

  const startMs = Math.max(
    getDateSpanInstantStartMs(dateSpan, dateEnv),
    dateEnv.toDate(activeRange.start).valueOf(),
  )
  const endMs = Math.min(
    getDateSpanInstantEndMs(dateSpan, dateEnv),
    dateEnv.toDate(activeRange.end).valueOf(),
  )

  if (startMs < endMs) {
    const range = buildValidInstanceRange(
      { marker: dateEnv.timestampToMarker(startMs), instantMs: startMs },
      { marker: dateEnv.timestampToMarker(endMs), instantMs: endMs },
      dateEnv,
    )

    if (!range) {
      return null
    }

    return {
      ...dateSpan,
      range: { start: range.start, end: range.end },
      instantStartMs: startMs,
      instantEndMs: endMs,
    }
  }

  return null
}

function sliceTimelineDateSpan(
  dateSpan: DateSpan,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): TimelineRange[] {
  if (!tDateProfile.timeAxis) {
    return sliceTimelineRange(dateSpan.range, dateProfile, dateProfileGenerator, tDateProfile, dateEnv)
  }

  return sliceInstantSpan(
    getDateSpanInstantStartMs(dateSpan, dateEnv),
    getDateSpanInstantEndMs(dateSpan, dateEnv),
    dateProfile,
    dateProfileGenerator,
    tDateProfile,
    dateEnv,
  )
}

function sliceTimelineRange(
  origRange: EventInstanceRange,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): TimelineRange[] {
  if (tDateProfile.timeAxis) {
    return sliceInstantSpan(
      getRangeInstantStartMs(origRange, dateEnv),
      getRangeInstantEndMs(origRange, dateEnv),
      dateProfile,
      dateProfileGenerator,
      tDateProfile,
      dateEnv,
    )
  }

  let normalRange = normalizeRange(origRange, tDateProfile, dateEnv)
  let segs: TimelineRange[] = []

  // protect against when the span is entirely in an invalid date region
  if (
    computeDateSnapCoverage(normalRange.start, tDateProfile, dateEnv)
    < computeDateSnapCoverage(normalRange.end, tDateProfile, dateEnv)
  ) {
    // intersect the footprint's range with the grid's range
    let slicedRange = intersectRanges(normalRange, tDateProfile.normalizedRange)

    if (slicedRange) {
      segs.push({
        startDate: slicedRange.start,
        endDate: slicedRange.end,
        isStart: slicedRange.start.valueOf() === normalRange.start.valueOf()
          && isValidDate(slicedRange.start, tDateProfile, dateProfile, dateProfileGenerator),
        isEnd: slicedRange.end.valueOf() === normalRange.end.valueOf()
          && isValidDate(addMs(slicedRange.end, -1), tDateProfile, dateProfile, dateProfileGenerator),
      })
    }
  }

  return segs
}

function sliceInstantSpan(
  origStartMs: number,
  origEndMs: number,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): TimelineRange[] {
  const axisStartMs = getTimelineAxisStartMs(tDateProfile.timeAxis)
  const axisEndMs = getTimelineAxisEndMs(tDateProfile.timeAxis)

  if (axisStartMs == null) { // axis has no visible slots
    return []
  }

  // intersect the footprint's range with the grid's range
  const startMs = Math.max(origStartMs, axisStartMs)
  const endMs = Math.min(origEndMs, axisEndMs)

  if (
    startMs < endMs &&
    // protect against when the span is entirely in an invalid date region
    computeMsSlotCoverage(startMs, tDateProfile) < computeMsSlotCoverage(endMs, tDateProfile)
  ) {
    const startDate = dateEnv.timestampToMarker(startMs)
    const endDate = dateEnv.timestampToMarker(endMs)

    return [{
      startDate,
      endDate,
      startMs,
      endMs,
      isStart: startMs === origStartMs
        && isValidDate(startDate, tDateProfile, dateProfile, dateProfileGenerator),
      isEnd: endMs === origEndMs
        && isValidDate(dateEnv.timestampToMarker(endMs - 1), tDateProfile, dateProfile, dateProfileGenerator),
    }]
  }

  return []
}
