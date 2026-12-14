import { DateEnv, PlainMs, ZonedMs, isInt } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile } from './timeline-date-profile'

/*
How many slots (or snaps) of the timeline precede a date: the fractional slot index that
timeline-positioning.ts turns into pixels
*/

/*
For day axes only. Timed axes use computeMsSlotCoverage instead.
Returned value is between 0 and the number of snaps.
*/
export function computeDateSnapCoverage(date: PlainMs, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): number {
  let snapDiff = dateEnv.countDurationsBetween(
    tDateProfile.normalizedRange.start,
    date,
    tDateProfile.snapDuration,
  )

  if (snapDiff < 0) {
    return 0
  }

  if (snapDiff >= tDateProfile.snapDiffToIndex.length) {
    return tDateProfile.snapCnt
  }

  let snapDiffInt = Math.floor(snapDiff)
  let snapCoverage = tDateProfile.snapDiffToIndex[snapDiffInt]

  if (isInt(snapCoverage)) { // not an in-between value
    snapCoverage += snapDiff - snapDiffInt // add the remainder
  } else {
    // a fractional value, meaning the date is not visible
    // always round up in this case. works for start AND end dates in a range.
    snapCoverage = Math.ceil(snapCoverage)
  }

  return snapCoverage
}

/*
For timed axes only. How many of the visible slots precede a moment, between 0 and all of them. Inside a slot, it's
by the share of its real length, so slots keep their width when a clock change makes one shorter or longer. A hidden
moment, between two visible slots, is where they meet
*/
export function computeMsSlotCoverage(dateMs: ZonedMs, { slots }: TimelineDateProfile): number {
  // the first slot that ends after it
  let index = 0
  let end = slots.length

  while (index < end) {
    const middle = (index + end) >> 1

    if (slots[middle].range.end > dateMs) {
      end = middle
    } else {
      index = middle + 1
    }
  }

  const range = slots[index]?.range

  return range && dateMs > range.start
    ? index + (dateMs - range.start) / (range.end - range.start)
    : index
}
