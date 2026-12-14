import { PlainMs } from '../datelib/marker'
import { DateRange } from '../datelib/date-range'
import { DateEnv } from '../datelib/env'

// whether a day's number comes with its month's name. In views of more than one month
export function shouldDisplayMonthStart(date: PlainMs, currentRange: DateRange, dateEnv: DateEnv): boolean {
  const { start, end } = currentRange

  return end > dateEnv.addMonths(dateEnv.startOfMonth(start), 1) && (
    date === start || // the first day in the view
    (dateEnv.getDay(date) === 1 && date < end) // a month's first day
  )
}
