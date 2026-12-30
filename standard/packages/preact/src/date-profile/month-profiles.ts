import { DateProfile } from './DateProfileGenerator'
import { HiddenDays } from './hidden-days'
import { DateEnv } from '../datelib/env'
import { intersectRanges } from '../datelib/date-range'
import { createDuration } from '../datelib/duration'
import { buildDayTableRenderRange } from '../day-table/render-range'

const oneMonthDuration = createDuration(1, 'month')

// Use the generator's skip override on both edges, independently of its trim override.
export function buildMonthDateProfiles(
  dateProfile: DateProfile,
  hiddenDays: HiddenDays,
  dateEnv: DateEnv,
  fixedWeekCount?: boolean,
  showNonCurrentDates?: boolean,
): DateProfile[] {
  const { start, end } = dateProfile.currentRange
  let monthStart = start
  const monthDateProfiles: DateProfile[] = []

  while (monthStart < end) {
    const monthEnd = dateEnv.add(monthStart, oneMonthDuration)
    const currentRange = {
      start: hiddenDays.skip(monthStart),
      end: hiddenDays.skip(monthEnd, -1, true),
    }
    monthStart = monthEnd

    // A short month can fall entirely on hidden weekdays.
    if (currentRange.start >= currentRange.end) {
      continue
    }

    let renderRange = buildDayTableRenderRange({
      currentRange,
      snapToWeek: true,
      fixedWeekCount,
      dateEnv,
    })
    renderRange = {
      start: hiddenDays.skip(renderRange.start),
      end: hiddenDays.skip(renderRange.end, -1, true),
    }
    const activeRange = dateProfile.activeRange ?
      intersectRanges(
        dateProfile.activeRange,
        showNonCurrentDates ? renderRange : currentRange,
      ) :
      null

    monthDateProfiles.push({
      currentDate: dateProfile.currentDate,
      isValid: dateProfile.isValid,
      validRange: dateProfile.validRange,
      renderRange,
      activeRange,
      currentRange,
      currentRangeUnit: 'month',
      isRangeAllDay: true,
      dateIncrement: dateProfile.dateIncrement,
      slotMinTime: dateProfile.slotMinTime,
      slotMaxTime: dateProfile.slotMaxTime,
    })
  }

  return monthDateProfiles
}
