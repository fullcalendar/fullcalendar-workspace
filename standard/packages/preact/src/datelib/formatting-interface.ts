import type {
  DateMarker, ZonedInstant, ExpandedZonedInstant, VerboseFormattingData,
} from '@fullcalendar/core/protected-api'
import { CalendarSystem } from './calendar-system'
import type { DateFormatting } from './date-formatting'

export type { ZonedInstant, ExpandedZonedInstant, VerboseFormattingData }

export function expandZonedInstant(
  dateInfo: ZonedInstant,
  calendarSystem: CalendarSystem,
): ExpandedZonedInstant {
  let a = calendarSystem.markerToArray(dateInfo.marker)

  return {
    marker: dateInfo.marker,
    instantMs: dateInfo.instantMs,
    timeZoneOffset: (dateInfo.marker.valueOf() - dateInfo.instantMs) / 60000,
    array: a,
    year: a[0],
    month: a[1],
    day: a[2],
    hour: a[3],
    minute: a[4],
    second: a[5],
    millisecond: a[6],
  }
}

/*
What a formatter gets besides the date. DateEnv is one: its formatting, and its week rules for week
numbers.
*/
export interface DateFormattingContext {
  formatting: DateFormatting
  computeWeekNumber: (d: DateMarker) => number
}

export function createVerboseFormattingArg(
  start: ZonedInstant,
  end: ZonedInstant | null,
  context: DateFormattingContext,
): VerboseFormattingData {
  let { formatting } = context
  let startInfo = expandZonedInstant(start, formatting.calendarSystem)
  let endInfo = end ? expandZonedInstant(end, formatting.calendarSystem) : null

  return {
    date: startInfo,
    start: startInfo,
    end: endInfo,
    timeZone: formatting.timeZone,
    localeCodes: formatting.locale.codes,
  }
}

export type DateTimeFormatPartWithWeek = Omit<Intl.DateTimeFormatPart, 'type'> & {
  type: Intl.DateTimeFormatPart['type'] | 'week'
}

export type DateTimeRangeFormatPartWithWeek = Omit<Intl.DateTimeRangeFormatPart, 'type'> & {
  type: Intl.DateTimeRangeFormatPart['type'] | 'week'
}

export type CmdDateFormatterFunc = (
  cmd: string,
  data: VerboseFormattingData,
) => string | DateTimeFormatPartWithWeek[]

export interface DateFormatter {
  formatToParts(date: ZonedInstant, context: DateFormattingContext): DateTimeFormatPartWithWeek[]
  formatRangeToParts(
    start: ZonedInstant,
    end: ZonedInstant,
    context: DateFormattingContext,
  ): DateTimeRangeFormatPartWithWeek[]
}
