import type {
  DateMarker, ZonedInstant, ExpandedZonedInstant, VerboseFormattingData,
} from '@fullcalendar/core/protected-api'
import { CalendarSystem } from './calendar-system'
import type { Locale } from './locale'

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

export interface DateFormattingContext {
  timeZone: string
  locale: Locale
  calendarSystem: CalendarSystem
  computeWeekNumber: (d: DateMarker) => number
  weekTextLong: string
  weekTextShort: string
  cmdFormatter?: CmdDateFormatterFunc
}

export function createVerboseFormattingArg(
  start: ZonedInstant,
  end: ZonedInstant | null,
  context: DateFormattingContext,
): VerboseFormattingData {
  let startInfo = expandZonedInstant(start, context.calendarSystem)
  let endInfo = end ? expandZonedInstant(end, context.calendarSystem) : null

  return {
    date: startInfo,
    start: startInfo,
    end: endInfo,
    timeZone: context.timeZone,
    localeCodes: context.locale.codes,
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
