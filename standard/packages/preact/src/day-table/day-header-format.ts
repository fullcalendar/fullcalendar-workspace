import { createFormatter } from '../datelib/formatting'
import { DateFormatter } from '../datelib/formatting-interface'

/*
The day header's date format: the option, or a default for how many days and how narrow
*/

export const dayMicroWidth = 60

export const dayHeaderMicroFormat = createFormatter({
  weekday: 'narrow'
})

export function createDayHeaderFormatter(
  explicitFormat: DateFormatter,
  datesRepDistinctDays: boolean,
  dateCnt: number,
): DateFormatter {
  return explicitFormat || computeFallbackHeaderFormat(datesRepDistinctDays, dateCnt)
}

// module-level, so the formats they build are kept
const WEEKDAY_FORMAT = createFormatter({ weekday: 'short' }) // "Sat"
const SHORT_WEEKDAY_DAY_FORMAT = createFormatter({ // "Sat 11"
  weekday: 'short',
  weekdayJustify: 'start',
  day: 'numeric',
  omitCommas: true,
  omitTrailing: true,
})
const LONG_WEEKDAY_DAY_FORMAT = createFormatter({ // "Saturday 11"
  weekday: 'long',
  weekdayJustify: 'start',
  day: 'numeric',
  omitCommas: true,
  omitTrailing: true,
})

// Computes a default column header formatting string if `colFormat` is not explicitly defined
export function computeFallbackHeaderFormat(datesRepDistinctDays: boolean, dayCnt: number): DateFormatter {
  // if more than one week row, or if there are a lot of columns with not much space,
  // put just the day numbers will be in each cell
  if (!datesRepDistinctDays) {
    return WEEKDAY_FORMAT
  }

  if (dayCnt > 1) {
    return SHORT_WEEKDAY_DAY_FORMAT
  }

  return LONG_WEEKDAY_DAY_FORMAT
}
