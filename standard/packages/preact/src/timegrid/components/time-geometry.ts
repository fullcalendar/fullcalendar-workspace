import { PlainMs, startOfDay } from '../../datelib/marker'

export function computeSlatHeight(
  expandRows: boolean,
  slatCnt: number,
  explicitSlatMinHeight: number = 0,
  slatInnerHeight: number | undefined, // from the "inner" i think
  scrollerHeight: number | undefined,
): [
  slatHeight: number | undefined,
  slatLiquid: boolean,
] {
  if (!slatInnerHeight || !scrollerHeight) {
    return [undefined, false]
  }

  const slatMinHeight = Math.max(slatInnerHeight + 1, explicitSlatMinHeight)
  const slatLiquidHeight = scrollerHeight / slatCnt
  let slatLiquid: boolean
  let slatHeight: number

  if (expandRows && slatLiquidHeight >= slatMinHeight) {
    slatLiquid = true
    slatHeight = slatLiquidHeight
  } else {
    slatLiquid = false
    slatHeight = slatMinHeight
  }

  return [slatHeight, slatLiquid]
}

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
