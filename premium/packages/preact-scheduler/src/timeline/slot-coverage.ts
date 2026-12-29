import { DateEnv, PlainMs, ZonedMs, isInt } from '@fullcalendar/preact/protected-api'
import { TimelineDateProfile, TimelineSlot } from './timeline-date-profile'

// First boundary after a date. A hidden gap collapses to the adjacent edge.
export function findSlot(slots: TimelineSlot[], date: PlainMs): number {
  let low = 0
  let high = slots.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (slots[mid].endDate <= date) {
      low = mid + 1
    } else {
      high = mid
    }
  }
  return low
}

export function shownBefore(days: PlainMs[], date: PlainMs): number {
  const i = days.findIndex((day) => day + 86400000 > date)
  return i < 0 ? days.length : i + Math.max(0, (date - days[i]) / 86400000)
}

// The fractional number of visible slots before this civil date.
export function computeDateSlotCoverage(date: PlainMs, axis: TimelineDateProfile, dateEnv: DateEnv): number {
  if (axis.snapDiffToIndex.length) {
    return computeDateSnapCoverage(date, axis, dateEnv) / axis.snapsPerSlot
  }

  const { slots, usesVisibleDayGroups, slotDuration } = axis
  const i = findSlot(slots, date)
  const slot = slots[i]
  if (!slot) {
    const last = slots[i - 1]
    return last && usesVisibleDayGroups ? ((i - 1) * slotDuration.days + last.days.length) / slotDuration.days : i
  }
  if (date <= slot.date) {
    return i
  }
  if (slot.days) {
    const count = usesVisibleDayGroups ? slotDuration.days : slot.days.length
    // Divide once, so a shared edge stays exact when the previous event has a minimum width.
    return (i * count + shownBefore(slot.days, date)) / count
  }

  // Whole months get equal shares within quarters and years. Within a month, interpolate
  // by its actual civil days. A mixed month/day interval has only its two slot boundaries.
  if (!slotDuration.days && (slotDuration.months || slotDuration.years)) {
    const month = dateEnv.startOfMonth(date)
    const monthCount = dateEnv.diffWholeMonths(slot.date, slot.endDate)
    const elapsedMonths = dateEnv.diffWholeMonths(slot.date, month)
    const fraction = (date - month) / (dateEnv.addMonths(month, 1) - month)
    return (i * monthCount + elapsedMonths + fraction) / monthCount
  }

  return i + (date - slot.date) / (slot.endDate - slot.date)
}

function computeDateSnapCoverage(date: PlainMs, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): number {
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

// Fit overnight hours and the rest of their owning day in one column. All other days keep their scale.
export function projectEdgeTime(date: PlainMs, axis: TimelineDateProfile): PlainMs {
  const { dayBounds: days, edgeHours: hours } = axis
  const day = 86400000
  if (hours) {
    if (days.end - days.start === day) {
      return (days.start + (date - hours.start) * day / (hours.end - hours.start)) as PlainMs
    }
    if (date < days.start + day) {
      return (days.start + (date - hours.start) * day / (days.start + day - hours.start)) as PlainMs
    }
    if (date > days.end - day) {
      return (days.end - (hours.end - date) * day / (hours.end - days.end + day)) as PlainMs
    }
  }
  return date
}
