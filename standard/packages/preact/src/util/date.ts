import { DateMarker, startOfDay, addDays, diffDays, diffDayAndTime, compareMarkers, wallClockMs } from '../datelib/marker'
import { Duration, asRoughMs, createDuration } from '../datelib/duration'
import { DateEnv } from '../datelib/env'
import { DateRange, OpenDateRange } from '../datelib/date-range'

/* Date stuff that doesn't belong in datelib core
----------------------------------------------------------------------------------------------------------------------*/

// given a timed range, computes an all-day range that has the same exact duration,
// but whose start time is aligned with the start of the day.
export function computeAlignedDayRange(timedRange: DateRange): DateRange {
  let dayCnt = Math.floor(diffDays(timedRange.start, timedRange.end)) || 1
  let start = startOfDay(timedRange.start)
  let end = addDays(start, dayCnt)
  return { start, end }
}

// given a timed range, computes an all-day range based on how for the end date bleeds into the next day
// TODO: give nextDayThreshold a default arg
export function computeVisibleDayRange(timedRange: OpenDateRange, nextDayThreshold: Duration = createDuration(0)): OpenDateRange {
  let startDay: DateMarker = null
  let endDay: DateMarker = null

  if (timedRange.end) {
    endDay = startOfDay(timedRange.end)

    let endTimeMS: number = wallClockMs(timedRange.end) - wallClockMs(endDay) // # of milliseconds into `endDay`

    // If the end time is actually inclusively part of the next day and is equal to or
    // beyond the next day threshold, adjust the end to be the exclusive end of `endDay`.
    // Otherwise, leaving it as inclusive will cause it to exclude `endDay`.
    if (endTimeMS && endTimeMS >= asRoughMs(nextDayThreshold)) {
      endDay = addDays(endDay, 1)
    }
  }

  if (timedRange.start) {
    startDay = startOfDay(timedRange.start) // the beginning of the day the range starts

    // If end is within `startDay` but not past nextDayThreshold, assign the default duration of one day.
    if (endDay && compareMarkers(endDay, startDay) <= 0) {
      endDay = addDays(startDay, 1)
    }
  }

  return { start: startDay, end: endDay }
}

export function diffDates(date0: DateMarker, date1: DateMarker, dateEnv: DateEnv, largeUnit?: string) {
  if (largeUnit === 'year') {
    return createDuration(dateEnv.diffWholeYears(date0, date1), 'year')!
  }

  if (largeUnit === 'month') {
    return createDuration(dateEnv.diffWholeMonths(date0, date1), 'month')!
  }

  return diffDayAndTime(date0, date1) // returns a duration
}

// open ranges (null for an open end), by value
export function isOpenRangeEqual(range0: OpenDateRange | null, range1: OpenDateRange | null): boolean {
  if (!range0 || !range1) {
    return range0 === range1
  }

  return markerValue(range0.start) === markerValue(range1.start) &&
    markerValue(range0.end) === markerValue(range1.end)
}

function markerValue(marker: DateMarker | null | undefined): number | null {
  return marker ? wallClockMs(marker) : null
}
