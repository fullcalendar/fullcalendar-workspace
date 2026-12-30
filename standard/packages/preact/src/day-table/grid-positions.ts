import { addDays, PlainMs } from '../datelib/marker'
import { type Axis } from '../fullgrid'
import { DayTableCell } from './day-grid-range'

/*
DayGrid's positions: a date's row, the column and row under a point, and the row and cell elements
*/

// the first that ends with the date or later. a hidden day is in none
export function computeRowFromDate(date: PlainMs, cellRows: DayTableCell[][]): number {
  const row = cellRows.findIndex((cells) => date < addDays(cells[cells.length - 1].date, 1))

  return row === -1 ? cellRows.length - 1 : row
}

// How much a CSS transform scales an element. A FullGrid's positions are from before it, the pointer's are from after
export function computeScale(el: HTMLElement, elWidth: number, elHeight: number): { x: number, y: number } {
  return {
    x: scaleOf(elWidth, el.offsetWidth),
    y: scaleOf(elHeight, el.offsetHeight),
  }
}

function scaleOf(size: number, layoutSize: number): number {
  return (layoutSize && Math.abs(size - layoutSize) >= 1) ? size / layoutSize : 1 // the layout's is rounded
}

// The column under a point, of a FullGrid's columns. They might not fill the element: a scrollbar's space can be beside them
export function computeColFromAxis(
  positionLeft: number,
  elWidth: number,
  columns: Axis,
  isRtl: boolean,
): {
  col: number, // past the last one when beside them
  left: number,
  right: number,
} {
  const col = columns.index(isRtl ? elWidth - positionLeft : positionLeft)
  const start = columns.edge(col)
  const end = columns.edge(col + 1)

  return isRtl
    ? { col, left: elWidth - end, right: elWidth - start }
    : { col, left: start, right: end }
}

export function computeColFromPosition(
  positionLeft: number,
  elWidth: number,
  colCount: number,
  isRtl: boolean,
): {
  col: number,
  left: number,
  right: number,
} {
  const colWidth = elWidth / colCount
  const colFromLeft = Math.floor(positionLeft / colWidth)
  const col = isRtl ? (colCount - colFromLeft - 1) : colFromLeft
  const left = colFromLeft * colWidth
  const right = left + colWidth

  return { col, left, right }
}

export function computeRowFromPosition(
  positionTop: number,
  cellRows: DayTableCell[][],
  rowHeightMap: Map<string, number>,
): {
  row: number,
  top: number,
  bottom: number,
} {
  let row = 0
  let top = 0
  let bottom = 0

  for (const cells of cellRows) {
    const key = cells[0].key

    top = bottom
    bottom = top + rowHeightMap.get(key)

    if (positionTop < bottom) {
      break
    }

    row++
  }

  return { row, top, bottom }
}

// Hit elements
// -------------------------------------------------------------------------------------------------

export function getRowEl(rootEl: HTMLElement, row: number): HTMLElement {
  return rootEl.querySelectorAll('[role=row]')[row] as HTMLElement
}

export function getCellEl(rowEl: HTMLElement, col: number): HTMLElement {
  return rowEl.querySelectorAll('[role=cell], [role=gridcell]')[col] as HTMLElement
}

// what the calendar draws in a FullGrid's cell or lane, with the date and the user's class names
export function getGridCellEl(canvasEl: HTMLElement, index: number): HTMLElement {
  return getCellEl(canvasEl, index).firstElementChild as HTMLElement
}
