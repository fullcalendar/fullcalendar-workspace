import { PlainMs } from '../datelib/marker'
import { DateRange } from '../datelib/date-range'

// the days of the week a view hides (hiddenDays, weekends), as a value. see DateProfileGenerator.hiddenDays
export interface HiddenDays {
  isHidden(date: PlainMs): boolean
  // the first day from `date` (inclusive) that's shown, stepping by `inc`. `isExclusive` for an end date
  skip(date: PlainMs, inc?: number, isExclusive?: boolean): PlainMs
  // the range without hidden days at its ends. null if it's all hidden
  trim(range: DateRange): DateRange | null
}
