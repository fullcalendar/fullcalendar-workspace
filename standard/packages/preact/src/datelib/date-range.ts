import { PlainMs, DayMarker, addMs } from './marker'
import type { ZonedMs } from './time-zone'
import { DateEnv, DateInput } from './env'
import type { DateRange } from '@fullcalendar/core/protected-api'

export interface DateRangeInput {
  start?: DateInput
  end?: DateInput
}

export interface OpenDateRange {
  start: PlainMs | null
  end: PlainMs | null
}

export type { DateRange }

// a range of whole days: from a day's start to another's (exclusive)
export type DayRange = DateRange<DayMarker>

export function parseRange(input: DateRangeInput, dateEnv: DateEnv): OpenDateRange {
  let start = null
  let end = null

  if (input.start != null) {
    start = dateEnv.createMarker(input.start)
  }

  if (input.end != null) {
    end = dateEnv.createMarker(input.end)
  }

  if (start === null && end === null) {
    return null
  }

  if (start !== null && end !== null && end < start) {
    return null
  }

  return { start, end }
}

// The functions below take two ranges of either kind, plain or zoned, but both of the same

interface RangeOf<Ms> {
  start: Ms
  end: Ms
}

// SIDE-EFFECT: will mutate ranges.
// Will return a new array result.
export function invertRanges<Ms extends number>(ranges: RangeOf<Ms>[], constraintRange: RangeOf<Ms>): RangeOf<Ms>[] {
  let invertedRanges: RangeOf<Ms>[] = []
  let { start } = constraintRange // the end of the previous range. the start of the new range
  let i
  let dateRange

  // ranges need to be in order. required for our date-walking algorithm
  ranges.sort(compareRanges)

  for (i = 0; i < ranges.length; i += 1) {
    dateRange = ranges[i]

    // add the span of time before the event (if there is any)
    if (dateRange.start > start) {
      invertedRanges.push({ start, end: dateRange.start })
    }

    if (dateRange.end > start) {
      start = dateRange.end
    }
  }

  // add the span of time after the last event (if there is any)
  if (start < constraintRange.end) {
    invertedRanges.push({ start, end: constraintRange.end })
  }

  return invertedRanges
}

function compareRanges(range0: RangeOf<number>, range1: RangeOf<number>) {
  return range0.start - range1.start // earlier ranges go first
}

export function intersectRanges<Ms extends PlainMs | ZonedMs>(range0: RangeOf<Ms | null>, range1: RangeOf<Ms | null>): RangeOf<Ms> | null {
  let { start, end } = range0
  let newRange = null

  if (range1.start !== null) {
    if (start === null) {
      start = range1.start
    } else {
      start = start >= range1.start ? start : range1.start
    }
  }

  if (range1.end != null) {
    if (end === null) {
      end = range1.end
    } else {
      end = end <= range1.end ? end : range1.end
    }
  }

  if (start === null || end === null || start < end) {
    newRange = { start, end }
  }

  return newRange
}

export function rangesEqual<Ms extends number>(range0: RangeOf<Ms | null>, range1: RangeOf<Ms | null>): boolean {
  return range0.start === range1.start && range0.end === range1.end
}

export function rangesIntersect<Ms extends number>(range0: RangeOf<Ms | null>, range1: RangeOf<Ms | null>): boolean {
  return (range0.end === null || range1.start === null || range0.end > range1.start) &&
    (range0.start === null || range1.end === null || range0.start < range1.end)
}

export function rangeContainsRange<Ms extends number>(outerRange: RangeOf<Ms | null>, innerRange: RangeOf<Ms | null>): boolean {
  return (
    outerRange.start === null ||
    (innerRange.start !== null && innerRange.start >= outerRange.start)
  ) && (
    outerRange.end === null ||
    (innerRange.end !== null && innerRange.end <= outerRange.end)
  )
}

export function rangeContainsMarker(range: OpenDateRange, date: PlainMs): boolean {
  return (range.start === null || date >= range.start) &&
    (range.end === null || date < range.end)
}

// If the given date is not within the given range, move it inside.
// (If it's past the end, make it one millisecond before the end).
export function constrainMarkerToRange(date: PlainMs, range: DateRange): PlainMs {
  if (range.start != null && date < range.start) {
    return range.start
  }

  if (range.end != null && date >= range.end) {
    return addMs(range.end, -1)
  }

  return date
}
