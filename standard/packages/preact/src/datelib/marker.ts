import { Duration } from './duration'

import type { PlainMs } from '@fullcalendar/core/protected-api'

export type { PlainMs }

/*
A marker is a wall-clock reading in the calendar's time zone, as a number: the milliseconds from 1970
to the reading, as if it were UTC. So markers compare with < and ===, and 0 is a marker like any
other: test for null, not truthiness. Its fields are a Date's UTC ones, in the ISO calendar (the
calendar system gives them in other calendars).
*/
declare const dayBrand: unique symbol
export type DayMarker = PlainMs & { readonly [dayBrand]: true } // a whole day, at its midnight

// a marker known to be at a day's start, as a DayMarker. startOfDay finds the day of any marker
export function asDayMarker(m: PlainMs): DayMarker {
  return m as DayMarker
}

export const MS_PER_DAY = 86400000

// Creating

/*
A marker from fields, with a 0-based month: [year, month, day, hours, minutes, seconds, ms]. Fields
left out are their unit's start, and values past their unit roll over into the next (month 12 is
the next year's first, day 0 the previous month's last). Null when a field isn't a number.
*/
export function arrayToMarker(a: number[]): PlainMs | null {
  let [year, ...rest] = a.length === 1 ? [a[0], 0] : a // Date.UTC needs a month
  let isShifted = isShiftedYear(year)
  let ms = Date.UTC(isShifted ? year + 400 : year, ...(rest as [number]))
  return toValidMs(isShifted ? ms - MS_PER_400_YEARS : ms) as PlainMs
}

export function markerToArray(m: PlainMs): number[] {
  let date = new Date(m)
  return [
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ]
}

// whole milliseconds, within the range Dates can hold. null for anything else
export function toValidMs(ms: number): number | null {
  let wholeMs = new Date(ms).valueOf()
  return isNaN(wholeMs) ? null : wholeMs
}

/*
Date.UTC and the Date constructor read years 0 to 99 as 1900 to 1999. Computing 400 years later and
taking those back off gives the same fields: the Gregorian calendar repeats every 400 years
*/
const MS_PER_400_YEARS = 146097 * MS_PER_DAY

function isShiftedYear(year: number): boolean {
  return year >= 0 && year < 100
}

// 0 for Sunday to 6 for Saturday
export function dayOfWeek(m: PlainMs): number {
  return new Date(m).getUTCDay()
}

// a string for keys and ids, one per date and time
export function markerKey(m: PlainMs): string {
  return new Date(m).toISOString()
}

// a Date whose UTC fields hold the reading. Custom views get these (ViewContentInfo)
export function markerToUtcDate(m: PlainMs): Date {
  return new Date(m)
}

export function markerFromUtcDate(date: Date): PlainMs | null {
  return toValidMs(date.valueOf()) as PlainMs
}

// Adding

// whole weeks and days. fractions are truncated

export function addWeeks<M extends PlainMs>(m: M, n: number): M {
  return addDays(m, Math.trunc(n) * 7)
}

export function addDays<M extends PlainMs>(m: M, n: number): M {
  return m + Math.trunc(n) * MS_PER_DAY as M
}

// truncates the sum, not `n`, which can be a hair below a whole number (1.001 seconds is 1000.9999999999999)
export function addMs(m: PlainMs, n: number): PlainMs {
  return Math.trunc(m + n) as PlainMs
}

// Diffing (all return floats)

export function diffWeeks(m0: PlainMs, m1: PlainMs) {
  return diffDays(m0, m1) / 7
}

export function diffDays(m0: PlainMs, m1: PlainMs) {
  return (m1 - m0) / MS_PER_DAY
}

export function diffHours(m0: PlainMs, m1: PlainMs) {
  return (m1 - m0) / (1000 * 60 * 60)
}

export function diffMinutes(m0: PlainMs, m1: PlainMs) {
  return (m1 - m0) / (1000 * 60)
}

export function diffSeconds(m0: PlainMs, m1: PlainMs) {
  return (m1 - m0) / 1000
}

export function diffDayAndTime(m0: PlainMs, m1: PlainMs): Duration {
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

export function diffWholeWeeks(m0: PlainMs, m1: PlainMs): number {
  let d = diffWholeDays(m0, m1)

  if (d !== null && d % 7 === 0) {
    return d / 7
  }

  return null
}

export function diffWholeDays(m0: PlainMs, m1: PlainMs): number {
  if (timeAsMs(m0) === timeAsMs(m1)) {
    return Math.round(diffDays(m0, m1))
  }
  return null
}

// Start-Of

export function startOfDay(m: PlainMs): DayMarker {
  return startOfUnit(m, MS_PER_DAY) as DayMarker
}

export function startOfHour(m: PlainMs): PlainMs {
  return startOfUnit(m, 1000 * 60 * 60)
}

export function startOfMinute(m: PlainMs): PlainMs {
  return startOfUnit(m, 1000 * 60)
}

export function startOfSecond(m: PlainMs): PlainMs {
  return startOfUnit(m, 1000)
}

function startOfUnit(m: PlainMs, unitMs: number): PlainMs {
  return Math.floor(m / unitMs) * unitMs as PlainMs
}

// Week Computation

export function weekOfYear(marker: PlainMs, dow: number, doy: number) {
  let y = new Date(marker).getUTCFullYear()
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

function weekOfGivenYear(marker: PlainMs, year: number, dow: number, doy: number) {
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
    a[6] || 0,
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

export function timeAsMs(m: PlainMs) {
  return m - startOfDay(m)
}
