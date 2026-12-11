import { RenderRangeBuilder } from '../date-profile/DateProfileGenerator'
import { DateRange } from '../datelib/date-range'
import { DateEnv } from '../datelib/env'
import { addWeeks, diffWeeks, addDays, markersEqual } from '../datelib/marker'

/*
The table views' render range (the daygrid and multimonth plugins' dateProfileRenderRange view option):
year and month ranges snapped to whole weeks, and six weeks with fixedWeekCount. One function object for
both plugins, so their views with equal inputs share a generator (was TableDateProfileGenerator)
*/
export const tableRenderRange: RenderRangeBuilder = (currentRange, currentRangeUnit, isRangeAllDay, props) => {
  return buildDayTableRenderRange({
    currentRange,
    snapToWeek: /^(year|month)$/.test(currentRangeUnit),
    fixedWeekCount: props.fixedWeekCount,
    dateEnv: props.dateEnv,
  })
}

export function buildDayTableRenderRange(props: {
  currentRange: DateRange,
  snapToWeek: boolean,
  fixedWeekCount: boolean,
  dateEnv: DateEnv,
}): DateRange {
  let { dateEnv, currentRange } = props
  let { start, end } = currentRange
  let endOfWeek

  // year and month views should be aligned with weeks. this is already done for week
  if (props.snapToWeek) {
    start = dateEnv.startOfWeek(start)

    // make end-of-week if not already
    endOfWeek = dateEnv.startOfWeek(end)
    if (!markersEqual(endOfWeek, end)) {
      end = addWeeks(endOfWeek, 1)
    }
  }

  // ensure 6 weeks
  if (props.fixedWeekCount) {
    // TODO: instead of these date-math gymnastics (for multimonth view),
    // compute dateprofiles of all months, then use start of first and end of last.
    let lastMonthRenderStart = dateEnv.startOfWeek(
      dateEnv.startOfMonth(addDays(currentRange.end, -1)),
    )

    let rowCount = Math.ceil( // could be partial weeks due to hiddenDays
      diffWeeks(lastMonthRenderStart, end),
    )
    end = addWeeks(end, 6 - rowCount)
  }

  return { start, end }
}
