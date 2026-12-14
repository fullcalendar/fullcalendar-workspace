import { PlainMs, DayMarker, addMs } from './marker'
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

// SIDE-EFFECT: will mutate ranges.
// Will return a new array result.
export function invertRanges(ranges: DateRange[], constraintRange: DateRange): DateRange[] {
  let invertedRanges: DateRange[] = []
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

function compareRanges(range0: DateRange, range1: DateRange) {
  return range0.start - range1.start // earlier ranges go first
}

export function intersectRanges(range0: OpenDateRange, range1: OpenDateRange): OpenDateRange {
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

export function rangesEqual(range0: OpenDateRange, range1: OpenDateRange): boolean {
  return range0.start === range1.start && range0.end === range1.end
}

export function rangesIntersect(range0: OpenDateRange, range1: OpenDateRange): boolean {
  return (range0.end === null || range1.start === null || range0.end > range1.start) &&
    (range0.start === null || range1.end === null || range0.start < range1.end)
}

export function rangeContainsRange(outerRange: OpenDateRange, innerRange: OpenDateRange): boolean {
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
