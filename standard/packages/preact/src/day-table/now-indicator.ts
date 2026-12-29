import { PlainMs, addMs } from '../datelib/marker'
import { Duration } from '../datelib/duration'
import { intersectRanges } from '../datelib/date-range'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { TimeGridRange } from './time-grid-range'
import { computeActiveRange } from '../event-segs/slicing'
import { DayTableModel } from './model'
import { TIME_GRID_TIMED_LANE } from './lanes'
import { sliceRangeToCoords } from './slice-ranges'

/*
The now indicator's segs in a TimeGrid's date columns: a 1ms span at `nowDate`, first clipped to the
active range (the civil one when there's a nextDayThreshold, as the views pass one), then cut by the
slot-widened date columns. The segs carry no event range. The resource views put them into their view
columns
*/
export function sliceDayTableNowIndicator(
  nowDate: PlainMs,
  model: DayTableModel,
  dateProfile: DateProfile,
  nextDayThreshold: Duration | null,
): TimeGridRange[] {
  let activeRange = computeActiveRange(dateProfile, Boolean(nextDayThreshold))
  let range = activeRange && intersectRanges({ start: nowDate, end: addMs(nowDate, 1) }, activeRange) // 1ms, protect against null range

  return range
    ? sliceRangeToCoords(range, model.daySeries, model.dayCols, TIME_GRID_TIMED_LANE) as TimeGridRange[]
    : []
}
