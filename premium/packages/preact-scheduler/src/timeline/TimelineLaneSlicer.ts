import {
  DateRange, intersectRanges, addMs, DateProfile,
  DateProfileGenerator, DateEnv, PlainMs, DateSpan, DateValueRange, ZonedMs, ZonedRange,
  CoordRange, CalendarContext,
  EventStore, EventUiBases, EventInteractionState, EventRangeProps,
  SliceableProps, SlicedProps, SlicedEventInteraction,
  memoize, sliceEventStore, buildFraming,
  sliceEventRangesToSegs, buildBusinessHourRanges, sliceDateSpanToSegs,
} from '@fullcalendar/preact/protected-api'
import { Duration, EventRenderRange } from '@fullcalendar/preact/public-api'
import { normalizeRange, isValidDate, TimelineDateProfile } from './timeline-date-profile'
import { computeDateSlotCoverage, computeMsSlotCoverage, projectEdgeTime } from './slot-coverage'

export interface TimelineRange {
  // the point of this range is because it might be different than seg.eventRange.range
  // because the date might have been rounded to the start of a week or a month
  startDate: PlainMs
  endDate: PlainMs
  // the moments. only on timed axes, and on all their segs
  startMs?: ZonedMs
  endMs?: ZonedMs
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
Timed axes (tDateProfile.isTimeScale) slice by moments, so DST gaps/folds position correctly.
Whole-day axes slice by wall-clock readings.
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
    const businessThreshold = nextDayThreshold
    const { slotPrecision } = axis[2]
    if (slotPrecision === 'time' || slotPrecision === 'slot') {
      nextDayThreshold = null
    }
    let { eventUiBases } = props
    let eventSegs = this.sliceEvents(props.eventStore, eventUiBases, nextDayThreshold, ...axis)

    return {
      dateSelectionSegs: this.sliceDateSelection(props.dateSelection, eventUiBases, context, ...axis),
      businessHourSegs: this.sliceBusinessHours(props.businessHours, businessThreshold, context, ...axis),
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
  return sliceRanges(buildBusinessHourRanges(businessHours, buildAxisFraming(axis), nextDayThreshold, context), axis, true)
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

  let rangeRes = sliceStore(eventStore, eventUiBases, nextDayThreshold, axis)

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
    segs: sliceRanges(sliceStore(interaction.mutatedEvents, eventUiBases, nextDayThreshold, axis).fg, axis),
    affectedInstances: interaction.affectedEvents.instances,
    isEvent: interaction.isEvent,
  } : null
}

function sliceDateSelection(
  dateSpan: DateSpan | null,
  eventUiBases: EventUiBases,
  context: CalendarContext,
  ...axis: Axis
): TimelineSeg[] {
  return sliceDateSpanToSegs(
    dateSpan,
    buildAxisFraming(axis),
    eventUiBases,
    context,
    (range) => sliceTimelineRange(range, ...axis),
  )
}

function buildAxisFraming(axis: Axis): DateValueRange {
  const [profile, , { isTimeScale }, dateEnv] = axis
  return buildFraming(profile, !isTimeScale, isTimeScale ? dateEnv.zone : undefined)
}

function sliceStore(eventStore: EventStore, eventUiBases: EventUiBases, nextDayThreshold: Duration | null, axis: Axis) {
  const [profile, , { isTimeScale }, dateEnv] = axis
  return sliceEventStore(
    eventStore, eventUiBases, buildAxisFraming(axis), dateEnv.zone, nextDayThreshold,
    profile.activeDayRange && !isTimeScale ? profile.activeRange : undefined,
  )
}

function sliceRanges(eventRanges: EventRenderRange[], axis: Axis, business = false): TimelineSeg[] {
  return sliceEventRangesToSegs(eventRanges, (range, event) => {
    // Only geometry uses the projected dates. Hooks and more links keep the actual times.
    if (!business && axis[2].edgeHours && (!event.def.allDay || !event.instance)) {
      range = { start: projectEdgeTime(range.start, axis[2]), end: projectEdgeTime(range.end, axis[2]) }
    }
    return sliceTimelineRange(range, ...axis)
  }, false)
}

// the range is of the framing's kind
function sliceTimelineRange(
  origRange: DateRange | ZonedRange,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): TimelineRange[] {
  if (tDateProfile.isTimeScale) {
    return sliceMoments(origRange as ZonedRange, dateProfile, dateProfileGenerator, tDateProfile, dateEnv)
  }

  const roundsUnit = tDateProfile.largeUnit && tDateProfile.slotPrecision === 'auto'
  let normalRange = normalizeRange(origRange as DateRange, tDateProfile, dateEnv)
  let segs: TimelineRange[] = []

  // protect against when the span is entirely in an invalid date region
  if (
    computeDateSlotCoverage(normalRange.start, tDateProfile, dateEnv)
    < computeDateSlotCoverage(normalRange.end, tDateProfile, dateEnv)
  ) {
    // intersect the footprint's range with the grid's range
    let slicedRange = intersectRanges(normalRange, tDateProfile.normalizedRange)

    if (slicedRange) {
      segs.push({
        startDate: slicedRange.start,
        endDate: slicedRange.end,
        isStart: slicedRange.start === normalRange.start
          && (roundsUnit || isValidDate(slicedRange.start, tDateProfile, dateProfile, dateProfileGenerator)),
        isEnd: slicedRange.end === normalRange.end
          && (roundsUnit || isValidDate(addMs(slicedRange.end, -1), tDateProfile, dateProfile, dateProfileGenerator)),
      })
    }
  }

  return segs
}

function sliceMoments(
  origRange: ZonedRange,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
): TimelineRange[] {
  const { slots } = tDateProfile

  if (!slots.length) {
    return []
  }

  // intersect the footprint's range with the grid's range
  const startMs = Math.max(origRange.start, slots[0].range.start) as ZonedMs
  const endMs = Math.min(origRange.end, slots[slots.length - 1].range.end) as ZonedMs

  if (
    startMs < endMs &&
    // protect against when the span is entirely in an invalid date region
    computeMsSlotCoverage(startMs, tDateProfile) < computeMsSlotCoverage(endMs, tDateProfile)
  ) {
    const { zone } = dateEnv
    const startDate = zone.toPlain(startMs)
    const endDate = zone.toPlain(endMs)

    return [{
      startDate,
      endDate,
      startMs,
      endMs,
      isStart: startMs === origRange.start
        && isValidDate(startDate, tDateProfile, dateProfile, dateProfileGenerator),
      isEnd: endMs === origRange.end
        && isValidDate(zone.toPlain(endMs - 1 as ZonedMs), tDateProfile, dateProfile, dateProfileGenerator),
    }]
  }

  return []
}
