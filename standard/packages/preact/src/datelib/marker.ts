import * as PlainDateTimeFns from 'temporal-polyfill/fns/PlainDateTime'
import { Duration } from './duration'

import type { DateMarker } from '@fullcalendar/core/protected-api'

export type { DateMarker }

/*
A marker is the wall-clock reading in the calendar's time zone: a Temporal PlainDateTime record, in
the ISO calendar (the calendar system gives its fields in other calendars). Two kinds:
- DayMarker: a whole day, at its midnight
- DateTimeMarker: a date and a time of day
A plain DateMarker is either, where a value can be both (an event's range, a date span).
*/
declare const dayBrand: unique symbol
declare const dateTimeBrand: unique symbol
export type DayMarker = DateMarker & { readonly [dayBrand]: true }
export type DateTimeMarker = DateMarker & { readonly [dateTimeBrand]: true }

// a marker as the record it is, for temporal-polyfill's functions (DateMarker is declared by fields)
export function toRecord(m: DateMarker): PlainDateTimeFns.Record {
  return m as PlainDateTimeFns.Record
}

// a marker known to be at a day's start, as a DayMarker. startOfDay finds the day of any marker
export function asDayMarker(m: DateMarker): DayMarker {
  return m as DayMarker
}

// a day as a date-time: its midnight
export function dayToDateTime(day: DayMarker): DateTimeMarker {
  return day as DateMarker as DateTimeMarker
}

// Creating

/*
A marker from fields, with a 0-based month: [year, month, day, hours, minutes, seconds, ms]. Fields
left out are their unit's start, and values past their unit roll over into the next (month 12 is
the next year's first, day 0 the previous month's last). Null when a field isn't a number.
*/
export function arrayToMarker(a: number[]): DateMarker | null {
  return markerFromWallClockMs(utcMsFromArray(a))
}

export function markerToArray(m: DateMarker): number[] {
  return [m.year, m.month - 1, m.day, m.hour, m.minute, m.second, m.millisecond]
}

// the marker for a wall-clock reading given as milliseconds since 1970, as if it were UTC
export function markerFromWallClockMs(ms: number): DateMarker | null {
  let date = new Date(ms)

  if (isNaN(date.valueOf())) { // not a number, or past the range Dates can hold
    return null
  }

  return PlainDateTimeFns.create(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  )
}

// the wall-clock reading as milliseconds since 1970, as if it were UTC. for wall-clock arithmetic
export function wallClockMs(m: DateMarker): number {
  return utcMsFromArray(markerToArray(m))
}

// as Date.UTC gives them (a field that isn't a number gives NaN), but years 0 to 99 as themselves
function utcMsFromArray(a: number[]): number {
  let [year, ...rest] = a.length === 1 ? [a[0], 0] : a // Date.UTC needs a month
  let isShifted = isShiftedYear(year)
  let ms = Date.UTC(isShifted ? year + 400 : year, ...(rest as [number]))
  return isShifted ? ms - MS_PER_400_YEARS : ms
}

/*
Date.UTC and the Date constructor read years 0 to 99 as 1900 to 1999. Computing 400 years later and
taking those back off gives the same fields: the Gregorian calendar repeats every 400 years
*/
const MS_PER_400_YEARS = 146097 * 86400000

function isShiftedYear(year: number): boolean {
  return year >= 0 && year < 100
}

// Comparing

// negative if m0 is before m1, positive if after, zero if equal (as Temporal's compare)
export function compareMarkers(m0: DateMarker, m1: DateMarker): number {
  return PlainDateTimeFns.compare(toRecord(m0), toRecord(m1))
}

export function markersEqual(m0: DateMarker, m1: DateMarker): boolean {
  return PlainDateTimeFns.compare(toRecord(m0), toRecord(m1)) === 0
}

// 0 for Sunday to 6 for Saturday
export function dayOfWeek(m: DateMarker): number {
  return PlainDateTimeFns.dayOfWeek(toRecord(m)) % 7 // Temporal's Sunday is 7
}

// a string for keys and ids, one per date and time. as Date's toISOString always gave
export function markerKey(m: DateMarker): string {
  return new Date(wallClockMs(m)).toISOString()
}

/*
A Date whose UTC fields hold the reading, as markers were before they were records. Custom views get
these (ViewContentInfo), and zoomTo takes one
*/
export function markerToUtcDate(m: DateMarker): Date {
  return new Date(wallClockMs(m))
}

export function markerFromUtcDate(date: Date): DateMarker | null {
  return markerFromWallClockMs(date.valueOf())
}

export function isMarker(input: unknown): input is DateMarker {
  return PlainDateTimeFns.isRecord(input)
}

// Adding

// whole units: Temporal rejects fractions, which Date arithmetic truncated

export function addWeeks<M extends DateMarker>(m: M, n: number): M {
  return PlainDateTimeFns.addWeeks(toRecord(m), Math.trunc(n)) as DateMarker as M
}

export function addDays<M extends DateMarker>(m: M, n: number): M {
  return PlainDateTimeFns.addDays(toRecord(m), Math.trunc(n)) as DateMarker as M
}

export function addMs(m: DateMarker, n: number): DateMarker {
  return PlainDateTimeFns.addMilliseconds(toRecord(m), Math.trunc(n))
}

// Diffing (all return floats)

export function diffWeeks(m0: DateMarker, m1: DateMarker) {
  return diffDays(m0, m1) / 7
}

export function diffDays(m0: DateMarker, m1: DateMarker) {
  return (wallClockMs(m1) - wallClockMs(m0)) / (1000 * 60 * 60 * 24)
}

export function diffHours(m0: DateMarker, m1: DateMarker) {
  return (wallClockMs(m1) - wallClockMs(m0)) / (1000 * 60 * 60)
}

export function diffMinutes(m0: DateMarker, m1: DateMarker) {
  return (wallClockMs(m1) - wallClockMs(m0)) / (1000 * 60)
}

export function diffSeconds(m0: DateMarker, m1: DateMarker) {
  return (wallClockMs(m1) - wallClockMs(m0)) / 1000
}

export function diffDayAndTime(m0: DateMarker, m1: DateMarker): Duration {
  let m0day = startOfDay(m0)
  let m1day = startOfDay(m1)

  return {
    years: 0,
    months: 0,
    days: Math.round(diffDays(m0day, m1day)),
    milliseconds: timeAsMs(m1) - timeAsMs(m0),
  }
}

// Diffing Whole Units

export function diffWholeWeeks(m0: DateMarker, m1: DateMarker): number {
  let d = diffWholeDays(m0, m1)

  if (d !== null && d % 7 === 0) {
    return d / 7
  }

  return null
}

export function diffWholeDays(m0: DateMarker, m1: DateMarker): number {
  if (timeAsMs(m0) === timeAsMs(m1)) {
    return Math.round(diffDays(m0, m1))
  }
  return null
}

// Start-Of

export function startOfDay(m: DateMarker): DayMarker {
  return asDayMarker(PlainDateTimeFns.startOfDay(toRecord(m)))
}

export function startOfHour(m: DateMarker): DateMarker {
  return PlainDateTimeFns.startOfHour(toRecord(m))
}

export function startOfMinute(m: DateMarker): DateMarker {
  return PlainDateTimeFns.startOfMinute(toRecord(m))
}

export function startOfSecond(m: DateMarker): DateMarker {
  return PlainDateTimeFns.startOfSecond(toRecord(m))
}

// Week Computation

export function weekOfYear(marker: DateMarker, dow: number, doy: number) {
  let y = marker.year
  let w = weekOfGivenYear(marker, y, dow, doy)

  if (w < 1) {
    return weekOfGivenYear(marker, y - 1, dow, doy)
  }

  let nextW = weekOfGivenYear(marker, y + 1, dow, doy)
  if (nextW >= 1) {
    return Math.min(w, nextW)
  }

  return w
}

function weekOfGivenYear(marker: DateMarker, year: number, dow: number, doy: number) {
  let firstWeekStart = arrayToMarker([year, 0, 1 + firstWeekOffset(year, dow, doy)])
  let dayStart = startOfDay(marker)
  let days = Math.round(diffDays(firstWeekStart, dayStart))

  return Math.floor(days / 7) + 1 // zero-indexed
}

// start-of-first-week - start-of-year
function firstWeekOffset(year: number, dow: number, doy: number) {
  // first-week day -- which january is always in the first week (4 for iso, 1 for other)
  let fwd = 7 + dow - doy

  // first-week day local weekday -- which local weekday is fwd
  let fwdlw = (7 + dayOfWeek(arrayToMarker([year, 0, fwd])) - dow) % 7

  return -fwdlw + fwd - 1
}

// Local Dates (real Dates, in the system's time zone)

export function dateToLocalArray(date: Date): number[] {
  return [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  ]
}

export function arrayToLocalDate(a: number[]): Date {
  let isShifted = isShiftedYear(a[0])
  let date = new Date(
    isShifted ? a[0] + 400 : a[0], // see isShiftedYear
    a[1] || 0,
    a[2] == null ? 1 : a[2], // day of month
    a[3] || 0,
    a[4] || 0,
    a[5] || 0,
  )

  if (isShifted) {
    date.setFullYear(date.getFullYear() - 400)
  }

  return date
}

// Other Utils

// a real Date (not a marker) that isn't Invalid Date
export function isValidDate(date: Date) {
  return !isNaN(date.valueOf())
}

export function timeAsMs(m: DateMarker) {
  return m.hour * 1000 * 60 * 60 +
    m.minute * 1000 * 60 +
    m.second * 1000 +
    m.millisecond
}
