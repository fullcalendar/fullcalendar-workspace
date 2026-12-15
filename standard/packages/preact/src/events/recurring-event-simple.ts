import { startOfDay, addDays, addMs, PlainMs, dayOfWeek } from '../datelib/marker'
import { Duration, subtractDurations } from '../datelib/duration'
import { DateRange, intersectRanges } from '../datelib/date-range'
import { DateValue, toPlainMs } from '../datelib/date-value'
import { DateEnv, DateInput } from '../datelib/env'
import { TimeZone } from '../datelib/time-zone'
import { RecurringType } from './recurring-event'
import { needsTimeZone } from './event-time-zone'
import { EventRefined } from './event-parse'
import { SIMPLE_RECURRING_REFINERS } from './recurring-event-simple-refiners'
import './recurring-event-simple-declare'
import { PluginInput } from '..'

/*
An implementation of recurring events that only supports every-day or weekly recurrences.
*/

interface SimpleRecurringData {
  daysOfWeek: number[] | null
  startTime: Duration | null
  startRecur: PlainMs | null
  endRecur: PlainMs | null
}

let recurring: RecurringType<SimpleRecurringData> = {
  parse(refined: EventRefined, dateEnv: DateEnv, zone: TimeZone) {
    let { daysOfWeek, startTime, endTime, startRecur, endRecur } = refined

    if (daysOfWeek || startTime || endTime || startRecur || endRecur) {
      let hasMoments = false
      let parseReading = (input: DateInput | null | undefined): PlainMs | null => {
        let date = input != null ? dateEnv.createMarkerMeta(input) : null
        hasMoments = hasMoments || needsTimeZone(date, true)
        return date && toPlainMs(date, zone)
      }

      return {
        typeData: {
          daysOfWeek: daysOfWeek ? daysOfWeek.map(Number) : null, // may be strings
          startTime: startTime || null,
          startRecur: parseReading(startRecur),
          endRecur: parseReading(endRecur),
        },
        allDayGuess: !startTime && !endTime,
        duration: refined.duration || (startTime && endTime ? subtractDurations(endTime, startTime) : null),
        isClockDuration: !refined.duration,
        hasMoments,
      }
    }

    return null
  },

  expand({ daysOfWeek, startTime, startRecur, endRecur }: SimpleRecurringData, framingRange: DateRange): DateValue[] {
    let range = intersectRanges(framingRange, { start: startRecur, end: endRecur })
    let starts: DateValue[] = []

    if (range) {
      for (let day: PlainMs = startOfDay(range.start); day < range.end; day = addDays(day, 1)) {
        if (!daysOfWeek || daysOfWeek.includes(dayOfWeek(day))) {
          starts.push({
            kind: 'plain',
            ms: startTime ? addMs(addDays(day, startTime.days), startTime.milliseconds) : day,
          })
        }
      }
    }

    return starts
  },
}

export const simpleRecurringEventsPlugin = {
  name: 'simple-recurring-event',
  recurringTypes: [recurring],
  eventRefiners: SIMPLE_RECURRING_REFINERS,
} as PluginInput
