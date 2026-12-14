import { Duration } from '../datelib/duration'
import { DateValue, DateValueRange, toPlainMs, toZonedMs } from '../datelib/date-value'
import { addDays, startOfDay } from '../datelib/marker'
import { TimeZone } from '../datelib/time-zone'
import { CalendarContext } from '../context/CalendarContext'

/*
An event's dates from its start and how long it lasts, or the default if that's not given. An all-day event
is at least one whole day
*/
export function buildDatesFromStart(
  start: DateValue,
  allDay: boolean,
  duration: Duration | null | undefined,
  { dateEnv, options }: CalendarContext,
  zone: TimeZone = dateEnv.zone, // that the start is read in
): DateValueRange {
  if (allDay) {
    let startDay = startOfDay(toPlainMs(start, zone))
    let endDay = startOfDay(dateEnv.add(startDay, duration || options.defaultAllDayEventDuration))

    return { kind: 'plain', range: { start: startDay, end: endDay > startDay ? endDay : addDays(startDay, 1) } }
  }

  let startMs = toZonedMs(start, zone)

  return {
    kind: 'zoned',
    range: { start: startMs, end: dateEnv.addZoned(startMs, duration || options.defaultTimedEventDuration, zone) },
  }
}
