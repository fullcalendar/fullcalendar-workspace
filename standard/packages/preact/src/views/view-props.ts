import { DateProfile } from '../date-profile/DateProfileGenerator'
import { EventStore } from '../events/event-store'
import { EventInstance, getEventDates } from '../events/event-instance'
import { toPlainRange } from '../datelib/date-value'
import { TimeZone } from '../datelib/time-zone'
import type { ViewImpl } from '../api/ViewImpl'
import { EventUiBases } from '../events/event-ui'
import { sliceEventStore, EventRenderRange } from '../event-segs/event-ranges'
import { DateSpan } from '../events/date-span'
import { EventInteractionState } from '../interactions/event-interaction-state'
import { Duration } from '../datelib/duration'
import { DateRange } from '../datelib/date-range'
import { PlainMs, markerFromUtcDate, markerToUtcDate } from '../datelib/marker'
import { ViewDisplayInfo } from './ViewContainer'

export interface ViewProps {
  className?: string
  dateProfile: DateProfile
  businessHours: EventStore
  eventStore: EventStore
  eventUiBases: EventUiBases
  dateSelection: DateSpan | null
  eventSelection: string
  eventDrag: EventInteractionState | null
  eventResize: EventInteractionState | null
  forPrint: boolean

  // only useful for top-level View, not nested components
  labelId: string | undefined
  labelStr: string | undefined
}

// HELPERS

/*
What a custom view's `content` gets. Its date profile, and the ranges sliceEvents gives, hold Dates
whose UTC fields hold the reading in the calendar's time zone, which is what custom views were written
against
*/
export type ViewContentInfo = Omit<ViewProps, 'dateProfile' | 'dateSelection'> & ViewDisplayInfo & {
  dateProfile: ViewContentDateProfile
  dateSelection: ViewContentDateSpan | null
  nextDayThreshold: Duration
}

type UtcDateRange = { start: Date, end: Date }

export interface ViewContentDateProfile extends Omit<
  DateProfile, 'currentDate' | 'validRange' | 'renderRange' | 'activeRange' | 'activeDayRange' | 'currentRange'
> {
  currentDate: Date
  validRange: { start: Date | null, end: Date | null }
  renderRange: UtcDateRange
  activeRange: UtcDateRange | null
  currentRange: UtcDateRange
}

export type ViewContentEventRange = Omit<EventRenderRange, 'range' | 'instance'> & {
  range: UtcDateRange
  instance: Omit<EventInstance, 'range'> & { range: UtcDateRange }
}

export type ViewContentDateSpan = Omit<DateSpan, 'range'> & { range: UtcDateRange }

export function buildViewContentDateSpan(dateSpan: DateSpan | null, zone: TimeZone): ViewContentDateSpan | null {
  return dateSpan && { ...dateSpan, kind: 'plain', range: rangeToUtcDates(toPlainRange(dateSpan, zone)) }
}

// each content date profile's date profile, for sliceEvents
const markerDateProfiles = new WeakMap<ViewContentDateProfile, DateProfile>()

export function buildViewContentDateProfile(
  dateProfile: DateProfile,
  slotMinTime: Duration,
  slotMaxTime: Duration,
): ViewContentDateProfile {
  const { activeDayRange, ...publicProfile } = dateProfile
  const contentDateProfile: ViewContentDateProfile = {
    ...publicProfile,
    slotMinTime,
    slotMaxTime,
    currentDate: markerToUtcDate(dateProfile.currentDate),
    validRange: {
      start: openEdgeToUtcDate(dateProfile.validRange.start),
      end: openEdgeToUtcDate(dateProfile.validRange.end),
    },
    renderRange: rangeToUtcDates(dateProfile.renderRange),
    activeRange: dateProfile.activeRange && rangeToUtcDates(dateProfile.activeRange),
    currentRange: rangeToUtcDates(dateProfile.currentRange),
  }
  markerDateProfiles.set(contentDateProfile, dateProfile)
  return contentDateProfile
}

/*
The date profile a custom view's content date profile was built from, with markers, for a custom view
that uses the protected API (useHitTarget)
*/
export function toMarkerDateProfile(contentDateProfile: ViewContentDateProfile): DateProfile {
  return markerDateProfiles.get(contentDateProfile)
}

function openEdgeToUtcDate(edge: PlainMs | null): Date | null {
  return edge == null ? null : markerToUtcDate(edge)
}

function rangeToUtcDates(range: DateRange): UtcDateRange {
  return { start: markerToUtcDate(range.start), end: markerToUtcDate(range.end) }
}

/*
if nextDayThreshold is specified, slicing is done in an all-day fashion.
you can get nextDayThreshold from context.nextDayThreshold
*/
export function sliceEvents(
  props: ViewContentInfo,
  allDay?: boolean,
): ViewContentEventRange[] {
  // from the given date profile, which a custom view may have copied or changed
  const { activeRange } = props.dateProfile
  const { zone } = (props.view as ViewImpl).dateEnv

  return sliceEventStore(
    props.eventStore,
    props.eventUiBases,
    {
      kind: 'plain',
      range: activeRange && {
        start: markerFromUtcDate(activeRange.start),
        end: markerFromUtcDate(activeRange.end),
      },
    },
    zone,
    allDay ? props.nextDayThreshold : null,
  ).fg.map((eventRange) => ({
    ...eventRange,
    range: rangeToUtcDates(eventRange.range as DateRange),
    instance: eventRange.instance && {
      ...eventRange.instance,
      range: rangeToUtcDates(toPlainRange(getEventDates(eventRange.def, eventRange.instance), zone)),
    },
  }))
}
