import { DateProfile } from '../date-profile/DateProfileGenerator'
import { addDays, diffWholeDays } from '../datelib/marker'
import { DateRange } from '../datelib/date-range'
import { DateEnv } from '../datelib/env'
import { DateFormatter, DateTimeRangeFormatPartWithWeek } from '../datelib/formatting-interface'
import { createFormatter } from '../datelib/formatting'
import { ViewOptionsRefined } from '../options/options'

// Computes the parts of the title at the top of the calendarApi for this view
export function buildTitleParts(
  dateProfile: DateProfile,
  viewOptions: ViewOptionsRefined,
  dateEnv: DateEnv,
): DateTimeRangeFormatPartWithWeek[] {
  let range: DateRange

  // for views that span a large unit of time, show the proper interval, ignoring stray days before and after
  if (/^(year|month)$/.test(dateProfile.currentRangeUnit)) {
    range = dateProfile.currentRange
  } else { // for day units or smaller, use the actual day range
    range = dateProfile.activeRange
  }

  let parts: DateTimeRangeFormatPartWithWeek[]
  let { start } = range
  // a range of whole days ends at the next day's start. the title names the last day itself
  let end = dateProfile.isRangeAllDay ? addDays(range.end, -1) : range.end

  if (viewOptions.titleFormat) {
    parts = dateEnv.formatRangeToParts(
      start,
      end,
      createFormatter(viewOptions.titleFormat),
    )
  } else {
    parts = dateEnv.formatRangeToParts(
      start,
      end,
      getTitleFormatter(dateProfile, viewOptions.disallowAmbigTitle, 'long'),
    )

    if (hasTwoMonths(parts)) {
      parts = dateEnv.formatRangeToParts(
        start,
        end,
        getTitleFormatter(dateProfile, viewOptions.disallowAmbigTitle, 'short'),
      )
    }
  }

  return parts
}

// module-level, so the formats they build are kept
const YEAR_TITLE_FORMAT = createFormatter({ year: 'numeric' })
const MONTH_TITLE_FORMATS = {
  long: createFormatter({ year: 'numeric', month: 'long' }),
  short: createFormatter({ year: 'numeric', month: 'short' }),
}
const DAY_TITLE_FORMAT = createFormatter({ year: 'numeric', month: 'long', day: 'numeric' })

// The formatter for the title of the current date range, when `titleFormat` isn't given
function getTitleFormatter(
  dateProfile: DateProfile,
  disallowAmbigTitle: boolean,
  monthFormat: 'long' | 'short'
): DateFormatter {
  const { currentRangeUnit } = dateProfile

  if (currentRangeUnit === 'year') {
    return YEAR_TITLE_FORMAT
  }

  if (currentRangeUnit === 'month') {
    return MONTH_TITLE_FORMATS[monthFormat]
  }

  if (!disallowAmbigTitle) {
    const days = diffWholeDays(
      dateProfile.currentRange.start,
      dateProfile.currentRange.end,
    )

    if (days !== null && days > 1) {
      return MONTH_TITLE_FORMATS[monthFormat]
    }
  }

  // one day. longer, like "September 9 2014"
  return DAY_TITLE_FORMAT
}

function hasTwoMonths(parts: DateTimeRangeFormatPartWithWeek[]): boolean {
  let hasStartMonth = false
  let hasEndMonth = false
  for (const part of parts) {
    if (part.type === 'month') {
      if (part.source === 'startRange') hasStartMonth = true
      if (part.source === 'endRange') hasEndMonth = true
    }
  }
  return hasStartMonth && hasEndMonth
}
