import { CalendarContext } from '../context/CalendarContext'
import { DateInput } from '../datelib/env'
import { DateValue } from '../datelib/date-value'
import { TimeZone, getTimeZone } from '../datelib/time-zone'

/*
Whose clock an event's times are on when they don't say: `eventTimeZone`'s. Without that option, it's the
calendar's `timeZone` when this is first needed, and stays that when `timeZone` changes, so that the same text
is always the same moment. But a server may answer with times in the zone it was asked for, so without the
option those of fetched events are in the calendar's. Either option's change fetches them again
*/
export type EventOrigin = 'given' | 'fetched'

export function getEventTimeZone(
  { options, dateEnv, calendarApi }: CalendarContext,
  origin: EventOrigin = 'given',
): TimeZone {
  return options.eventTimeZone
    ? getTimeZone(options.eventTimeZone)
    : (origin === 'given' && calendarApi._eventTimeZone) || dateEnv.zone
}

// a time needs a zone to be a moment, and a moment needs one to be a day
export function needsTimeZone(date: DateValue | null, allDay: boolean): boolean {
  return Boolean(date) && !allDay === (date.kind === 'plain')
}

// a date given to an event's method, as a moment or a day, or a reading of the calendar's clock
export function parseEventDate(input: DateInput, allDay: boolean, context: CalendarContext): DateValue | null {
  let { dateEnv, calendarApi } = context
  let date: DateValue | null = dateEnv.createMarkerMeta(input)

  if (needsTimeZone(date, allDay)) {
    let zone = calendarApi._eventTimeZone = getEventTimeZone(context)

    if (zone !== dateEnv.zone) {
      return date.kind === 'zoned'
        ? { kind: 'plain', ms: zone.toPlain(date.ms) }
        : { kind: 'zoned', ms: zone.toZoned(date.ms) }
    }
  }

  return date
}
