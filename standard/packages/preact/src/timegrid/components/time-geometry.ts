import { Duration, asRoughMs, createDuration } from '../../datelib/duration'
import { PlainMs, startOfDay } from '../../datelib/marker'
import { DateProfile } from '../../date-profile/DateProfileGenerator'

/*
The day of the column that the now-indicator is drawn within. Usually now's own day, but when slotMaxTime
extends past midnight, it might only be within the previous day's column (#6394).
Undefined if now isn't within any column.
*/
export function computeNowIndicatorDayDate(
  nowDate: PlainMs,
  nowIndicatorSegsByCol: unknown[][],
  cells: { date: PlainMs }[],
): PlainMs | undefined {
  const nowDay = startOfDay(nowDate)
  let firstDayDate: PlainMs | undefined

  for (let col = 0; col < cells.length; col++) {
    if (nowIndicatorSegsByCol[col]?.length) {
      const { date } = cells[col]

      if (date === nowDay) {
        return date
      }
      if (firstDayDate == null) {
        firstDayDate = date
      }
    }
  }

  return firstDayDate
}

/*
A `startOfDayDate` must be given for avoiding ambiguity over how to treat midnight.
*/
export function computeDateTopFrac(
  date: PlainMs,
  dateProfile: DateProfile,
  startOfDayDate?: PlainMs,
): number {
  if (startOfDayDate == null) {
    startOfDayDate = startOfDay(date)
  }
  return computeTimeTopFrac(
    createDuration(date - startOfDayDate),
    dateProfile,
  )
}

export function computeTimeTopFrac(time: Duration, dateProfile: DateProfile): number {
  const startMs = asRoughMs(dateProfile.slotMinTime)
  const endMs = asRoughMs(dateProfile.slotMaxTime)
  let frac = (time.milliseconds - startMs) / (endMs - startMs)

  frac = Math.max(0, frac)
  frac = Math.min(1, frac)

  return frac
}
