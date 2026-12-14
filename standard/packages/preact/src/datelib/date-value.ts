import { PlainMs, addMs } from './marker'
import { TimeZone, ZonedMs } from './time-zone'
import { DateRange, OpenDateRange, rangeContainsRange, rangesIntersect } from './date-range'
import type { DateValue } from '@fullcalendar/core/protected-api'

/*
A date or a range with its kind, where it can be either: a reading on a clock (plain) or a real moment
(zoned). And going from one kind to the other
*/
export type { DateValue }

export interface ZonedRange {
  start: ZonedMs
  end: ZonedMs
}

export interface OpenZonedRange {
  start: ZonedMs | null
  end: ZonedMs | null
}

export type DateValueRange =
  { kind: 'plain', range: DateRange } |
  { kind: 'zoned', range: ZonedRange }

export type OpenDateValueRange =
  { kind: 'plain', range: OpenDateRange } |
  { kind: 'zoned', range: OpenZonedRange }

export function toPlainMs(date: DateValue, zone: TimeZone): PlainMs {
  return date.kind === 'zoned' ? zone.toPlain(date.ms) : date.ms
}

export function toZonedMs(date: DateValue, zone: TimeZone): ZonedMs {
  return date.kind === 'zoned' ? date.ms : zone.toZoned(date.ms)
}

/*
What a clock reads during the range, for views with a wall-clock or whole-day axis. Where the clock goes
back during it, the end may read no later than the start. Then it's the start plus the real duration
*/
export function toPlainRange(dates: DateValueRange, zone: TimeZone): DateRange {
  if (dates.kind !== 'zoned') {
    return dates.range
  }

  let { range } = dates
  let start = zone.toPlain(range.start)
  let end = zone.toPlain(range.end)

  return { start, end: end > start ? end : addMs(start, range.end - range.start) }
}

/*
The range's moments. A start that a clock change skips moves forward, and may reach the end. Then the
range keeps its length from there
*/
export function toZonedRange(dates: DateValueRange, zone: TimeZone): ZonedRange
export function toZonedRange(dates: OpenDateValueRange, zone: TimeZone): OpenZonedRange
export function toZonedRange(dates: OpenDateValueRange, zone: TimeZone): OpenZonedRange {
  if (dates.kind === 'zoned') {
    return dates.range
  }

  let { range } = dates
  let start = range.start === null ? null : zone.toZoned(range.start)
  let end = range.end === null ? null : zone.toZoned(range.end)

  if (start !== null && end !== null && end <= start) {
    end = start + (range.end - range.start) as ZonedMs
  }

  return { start, end }
}

export function convertRange(dates: DateValueRange, kind: DateValueRange['kind'], zone: TimeZone): DateValueRange {
  return kind === 'zoned'
    ? { kind, range: toZonedRange(dates, zone) }
    : { kind, range: toPlainRange(dates, zone) }
}

/*
Two dates as a range, or null if they're not in order: two readings as readings, and as moments if
either is one
*/
export function joinDates(start: DateValue, end: DateValue, zone: TimeZone): DateValueRange | null {
  let dates = start.kind === 'zoned' || end.kind === 'zoned'
    ? { kind: 'zoned', range: { start: toZonedMs(start, zone), end: toZonedMs(end, zone) } }
    : { kind: 'plain', range: { start: start.ms, end: end.ms } }

  return dates.range.end > dates.range.start ? dates as DateValueRange : null
}

// readings are compared with readings. Anything else, as moments

export function dateValueRangesIntersect(dates0: DateValueRange, dates1: DateValueRange, zone: TimeZone): boolean {
  return dates0.kind === 'plain' && dates1.kind === 'plain'
    ? rangesIntersect(dates0.range, dates1.range)
    : rangesIntersect(toZonedRange(dates0, zone), toZonedRange(dates1, zone))
}

export function dateValueRangeContains(outer: OpenDateValueRange, inner: DateValueRange, zone: TimeZone): boolean {
  return outer.kind === 'plain' && inner.kind === 'plain'
    ? rangeContainsRange(outer.range, inner.range)
    : rangeContainsRange(toZonedRange(outer, zone), toZonedRange(inner, zone))
}
