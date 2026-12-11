import { DateMarker, DayMarker, addMs, compareMarkers, markersEqual } from './marker'
import { DateEnv, DateInput } from './env'
import type { DateRange } from '@fullcalendar/core/protected-api'

export interface DateRangeInput {
  start?: DateInput
  end?: DateInput
}

export interface OpenDateRange {
  start: DateMarker | null
  end: DateMarker | null
}

export type { DateRange }

// a range of whole days: from a day's start to another's (exclusive)
export type DayRange = DateRange<DayMarker>

export function parseRange(input: DateRangeInput, dateEnv: DateEnv): OpenDateRange {
  let start = null
  let end = null

  if (input.start) {
    start = dateEnv.createMarker(input.start)
  }

  if (input.end) {
    end = dateEnv.createMarker(input.end)
  }

  if (!start && !end) {
    return null
  }

  if (start && end && compareMarkers(end, start) < 0) {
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
    if (compareMarkers(dateRange.start, start) > 0) {
      invertedRanges.push({ start, end: dateRange.start })
    }

    if (compareMarkers(dateRange.end, start) > 0) {
      start = dateRange.end
    }
  }

  // add the span of time after the last event (if there is any)
  if (compareMarkers(start, constraintRange.end) < 0) {
    invertedRanges.push({ start, end: constraintRange.end })
  }

  return invertedRanges
}

function compareRanges(range0: DateRange, range1: DateRange) {
  return compareMarkers(range0.start, range1.start) // earlier ranges go first
}

export function intersectRanges(range0: OpenDateRange, range1: OpenDateRange): OpenDateRange {
  let { start, end } = range0
  let newRange = null

  if (range1.start !== null) {
    if (start === null) {
      start = range1.start
    } else {
      start = compareMarkers(start, range1.start) >= 0 ? start : range1.start
    }
  }

  if (range1.end != null) {
    if (end === null) {
      end = range1.end
    } else {
      end = compareMarkers(end, range1.end) <= 0 ? end : range1.end
    }
  }

  if (start === null || end === null || compareMarkers(start, end) < 0) {
    newRange = { start, end }
  }

  return newRange
}

export function rangesEqual(range0: OpenDateRange, range1: OpenDateRange): boolean {
  return edgesEqual(range0.start, range1.start) && edgesEqual(range0.end, range1.end)
}

// two edges of open ranges: both open, or both the same date
function edgesEqual(m0: DateMarker | null, m1: DateMarker | null): boolean {
  return m0 === null || m1 === null ? m0 === m1 : markersEqual(m0, m1)
}

export function rangesIntersect(range0: OpenDateRange, range1: OpenDateRange): boolean {
  return (range0.end === null || range1.start === null || compareMarkers(range0.end, range1.start) > 0) &&
    (range0.start === null || range1.end === null || compareMarkers(range0.start, range1.end) < 0)
}

export function rangeContainsRange(outerRange: OpenDateRange, innerRange: OpenDateRange): boolean {
  return (
    outerRange.start === null ||
    (innerRange.start !== null && compareMarkers(innerRange.start, outerRange.start) >= 0)
  ) && (
    outerRange.end === null ||
    (innerRange.end !== null && compareMarkers(innerRange.end, outerRange.end) <= 0)
  )
}

export function rangeContainsMarker(range: OpenDateRange, date: DateMarker): boolean {
  return (range.start === null || compareMarkers(date, range.start) >= 0) &&
    (range.end === null || compareMarkers(date, range.end) < 0)
}

// If the given date is not within the given range, move it inside.
// (If it's past the end, make it one millisecond before the end).
export function constrainMarkerToRange(date: DateMarker, range: DateRange): DateMarker {
  if (range.start != null && compareMarkers(date, range.start) < 0) {
    return range.start
  }

  if (range.end != null && compareMarkers(date, range.end) >= 0) {
    return addMs(range.end, -1)
  }

  return date
}
