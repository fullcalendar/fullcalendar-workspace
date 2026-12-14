import {
  PlainMs, DayMarker, asDayMarker, addDays, addMs,
  diffHours, diffMinutes, diffSeconds, diffWholeWeeks, diffWholeDays,
  startOfDay, startOfHour, startOfMinute, startOfSecond,
  arrayToMarker, timeAsMs, toValidMs,
} from './marker'
import { TimeZone, ZonedMs, getTimeZone } from './time-zone'
import { CalendarSystem } from './calendar-system'
import { DateFormatting } from './date-formatting'
import { WeekRules, startOfWeek, weekOfYear } from './week-rules'
import { Duration, asRoughYears, asRoughMonths, asRoughDays, asRoughMs } from './duration'
import {
  DateFormatter,
  DateTimeFormatPartWithWeek,
  DateTimeRangeFormatPartWithWeek,
  ZonedInstant,
} from './formatting-interface'
import { buildIsoString, formatTimeZoneOffset } from './formatting-utils'
import { parse } from './parsing'
import { DateValue, ZonedRange, toPlainMs } from './date-value'
import { isInt } from './utils'
import type {
  DateInput, ParsedDate, DateEnv as PluginDateEnv,
} from '@fullcalendar/core/protected-api'

export type { DateInput, ParsedDate }

/*
Date math in the calendar's time zone and calendar system: creating and parsing dates, adding,
diffing, start-of, week numbers. Each part (time zone, calendar system, week rules) is independent of the
others. What needs two of them is here.
*/
export class DateEnv implements PluginDateEnv {
  timeZone: string
  zone: TimeZone
  calendarSystem: CalendarSystem
  weekDow: number // which day begins the week. for plugins

  constructor(
    public formatting: DateFormatting, // also gives the time zone and calendar, so the two always agree
    private weekRules: WeekRules,
  ) {
    this.timeZone = formatting.timeZone
    this.zone = getTimeZone(formatting.timeZone)
    this.calendarSystem = formatting.calendarSystem
    this.weekDow = weekRules.dow
  }

  // Creating / Parsing

  createMarker(input: DateInput): PlainMs | null {
    let date = this.createMarkerMeta(input)
    return date && toPlainMs(date, this.zone)
  }

  createMarkerMeta(input: DateInput): ParsedDate | null {
    if (typeof input === 'string') {
      return this.parse(input)
    }

    let date: DateValue | null = null

    if (typeof input === 'number' || input instanceof Date) {
      date = { kind: 'zoned', ms: toValidMs(input.valueOf()) as ZonedMs }
    } else if (Array.isArray(input)) {
      date = { kind: 'plain', ms: arrayToMarker(input) }
    }

    return date && date.ms !== null ? { ...date, isTimeUnspecified: false } : null
  }

  parse(s: string): ParsedDate | null {
    let parts = parse(s)
    if (parts === null) {
      return null
    }

    let { marker, timeZoneOffset, isTimeUnspecified } = parts

    return timeZoneOffset === null
      ? { kind: 'plain', ms: marker, isTimeUnspecified }
      : { kind: 'zoned', ms: marker - timeZoneOffset * 60000 as ZonedMs, isTimeUnspecified, offset: timeZoneOffset }
  }

  // for plugins
  getTimeZone(id: string | number): TimeZone {
    return getTimeZone(typeof id === 'number' ? (id ? formatTimeZoneOffset(id, true) : 'UTC') : id)
  }

  // Accessors

  getYear(marker: PlainMs): number {
    return this.calendarSystem.getMarkerYear(marker)
  }

  getMonth(marker: PlainMs): number {
    return this.calendarSystem.getMarkerMonth(marker)
  }

  getDay(marker: PlainMs): number {
    return this.calendarSystem.getMarkerDay(marker)
  }

  // Adding / Subtracting

  // years and months by the calendar, then days and time
  add(marker: PlainMs, dur: Duration): PlainMs {
    if (dur.years || dur.months) {
      marker = this.calendarSystem.addYearsMonths(marker, dur.years, dur.months)
    }
    return addMs(addDays(marker, dur.days), dur.milliseconds)
  }

  /*
  A duration after a moment. Days and longer go by the clock in `zone`, then the time is real time, as the
  iCalendar standard says (RFC 5545, 3.3.6)
  */
  addZoned(z: ZonedMs, dur: Duration, zone = this.zone): ZonedMs {
    if (dur.years || dur.months || dur.days) {
      z = zone.toZoned(this.add(zone.toPlain(z), { ...dur, milliseconds: 0 }))
    }
    return z + dur.milliseconds as ZonedMs
  }

  subtract(marker: PlainMs, dur: Duration): PlainMs {
    return this.add(marker, {
      years: -dur.years,
      months: -dur.months,
      days: -dur.days,
      milliseconds: -dur.milliseconds,
    })
  }

  addYears(marker: PlainMs, n: number) {
    return this.calendarSystem.addYearsMonths(marker, n, 0)
  }

  addMonths(marker: PlainMs, n: number) {
    return this.calendarSystem.addYearsMonths(marker, 0, n)
  }

  // Diffing Whole Units

  diffWholeYears(m0: PlainMs, m1: PlainMs): number {
    let { calendarSystem } = this

    // the same month by its code: a leap month shifts the ordinals after it (Hebrew)
    if (
      timeAsMs(m0) === timeAsMs(m1) &&
      calendarSystem.getMarkerDay(m0) === calendarSystem.getMarkerDay(m1) &&
      calendarSystem.getMarkerMonthCode(m0) === calendarSystem.getMarkerMonthCode(m1)
    ) {
      return calendarSystem.getMarkerYear(m1) - calendarSystem.getMarkerYear(m0)
    }
    return null
  }

  diffWholeMonths(m0: PlainMs, m1: PlainMs): number {
    let { calendarSystem } = this

    if (
      timeAsMs(m0) === timeAsMs(m1) &&
      calendarSystem.getMarkerDay(m0) === calendarSystem.getMarkerDay(m1)
    ) {
      return calendarSystem.monthsBetween(m0, m1)
    }
    return null
  }

  // Range / Duration

  greatestWholeUnit(m0: PlainMs, m1: PlainMs) {
    let n = this.diffWholeYears(m0, m1)

    if (n !== null) {
      return { unit: 'year', value: n }
    }

    n = this.diffWholeMonths(m0, m1)

    if (n !== null) {
      return { unit: 'month', value: n }
    }

    n = diffWholeWeeks(m0, m1)

    if (n !== null) {
      return { unit: 'week', value: n }
    }

    n = diffWholeDays(m0, m1)

    if (n !== null) {
      return { unit: 'day', value: n }
    }

    n = diffHours(m0, m1)

    if (isInt(n)) {
      return { unit: 'hour', value: n }
    }

    n = diffMinutes(m0, m1)

    if (isInt(n)) {
      return { unit: 'minute', value: n }
    }

    n = diffSeconds(m0, m1)

    if (isInt(n)) {
      return { unit: 'second', value: n }
    }

    return { unit: 'millisecond', value: m1 - m0 }
  }

  countDurationsBetween(m0: PlainMs, m1: PlainMs, d: Duration) {
    // TODO: can use greatestWholeUnit
    let diff

    if (d.years) {
      diff = this.diffWholeYears(m0, m1)
      if (diff !== null) {
        return diff / asRoughYears(d)
      }
    }

    if (d.months) {
      diff = this.diffWholeMonths(m0, m1)
      if (diff !== null) {
        return diff / asRoughMonths(d)
      }
    }

    if (d.days) {
      diff = diffWholeDays(m0, m1)
      if (diff !== null) {
        return diff / asRoughDays(d)
      }
    }

    return (m1 - m0) / asRoughMs(d)
  }

  // Start-Of
  // these DON'T return zoned-dates. only UTC start-of dates

  startOf(m: PlainMs, unit: string) {
    if (unit === 'year') {
      return this.startOfYear(m)
    }
    if (unit === 'month') {
      return this.startOfMonth(m)
    }
    if (unit === 'week') {
      return this.startOfWeek(m)
    }
    if (unit === 'day') {
      return startOfDay(m)
    }
    if (unit === 'hour') {
      return startOfHour(m)
    }
    if (unit === 'minute') {
      return startOfMinute(m)
    }
    if (unit === 'second') {
      return startOfSecond(m)
    }
    return null
  }

  startOfYear(m: PlainMs): DayMarker {
    return asDayMarker(this.calendarSystem.arrayToMarker([
      this.calendarSystem.getMarkerYear(m),
    ]))
  }

  startOfMonth(m: PlainMs): DayMarker {
    return asDayMarker(this.calendarSystem.arrayToMarker([
      this.calendarSystem.getMarkerYear(m),
      this.calendarSystem.getMarkerMonth(m),
    ]))
  }

  startOfWeek(m: PlainMs): DayMarker {
    return startOfWeek(m, this.weekRules)
  }

  // Week Number

  computeWeekNumber(marker: PlainMs): number {
    let { weekRules } = this

    return weekRules.numberFunc
      ? weekRules.numberFunc(this.toDate(marker))
      : weekOfYear(marker, weekRules)
  }

  // Formatting. Formatters get the moment, with what the clock reads then

  formatToParts(marker: PlainMs, formatter: DateFormatter): DateTimeFormatPartWithWeek[] {
    return this.formatZonedToParts(this.zone.toZoned(marker), formatter)
  }

  formatZonedToParts(z: ZonedMs, formatter: DateFormatter): DateTimeFormatPartWithWeek[] {
    return formatter.formatToParts(this.buildZonedInstant(z), this)
  }

  formatRangeToParts(
    range: ZonedRange,
    formatter: DateFormatter,
    isEndExclusive?: boolean,
  ): DateTimeRangeFormatPartWithWeek[] {
    return formatter.formatRangeToParts(
      this.buildZonedInstant(range.start),
      this.buildZonedInstant(isEndExclusive ? range.end - 1 as ZonedMs : range.end),
      this,
    )
  }

  private buildZonedInstant(z: ZonedMs): ZonedInstant {
    return { marker: this.zone.toPlain(z), instantMs: z }
  }

  /*
  DUMB: the omitTime arg is dumb. if we omit the time, we want to omit the timezone offset. and if we do that,
  might as well use buildIsoString or some other util directly
  */
  formatIso(marker: PlainMs, extraOptions: any = {}): string {
    let timeZoneOffset = null

    if (!extraOptions.omitTimeZoneOffset) {
      timeZoneOffset = this.zone.offsetAt(this.zone.toZoned(marker)) / 60000
    }

    return buildIsoString(marker, timeZoneOffset, extraOptions.omitTime)
  }

  formatZonedIso(z: ZonedMs): string {
    return buildIsoString(this.zone.toPlain(z), this.zone.offsetAt(z) / 60000)
  }

  // Conversion

  toDate(m: PlainMs): Date {
    return new Date(this.zone.toZoned(m))
  }
}
