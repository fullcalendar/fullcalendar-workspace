import { type RefObject } from 'react'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { addDays } from '../datelib/marker'
import { Hit } from '../interactions/hit'
import { useHitTarget } from '../interactions/useHitTarget'
import { type GridHandle } from '../fullgrid'
import { DayTableCell } from './day-grid-range'
import { computeColFromAxis, computeScale, getGridCellEl } from './grid-positions'

export function buildDayHit(
  dateProfile: DateProfile,
  cell: DayTableCell,
  rect: Hit['rect'],
  getDayEl: () => HTMLElement,
): Hit {
  return {
    dateProfile,
    dateSpan: {
      kind: 'plain',
      range: {
        start: cell.date,
        end: addDays(cell.date, 1),
      },
      allDay: true,
      ...cell.dateSpanProps,
    },
    getDayEl,
    rect,
  }
}

/*
Hits for whole days, which are the cells of a FullGrid's section
*/
export function useDayHits(
  canvasRef: RefObject<HTMLElement | null>, // spans the cells
  gridRef: RefObject<GridHandle | null>, // the days are the columns of its `days` pane
  section: string,
  dateProfile: DateProfile,
  cellRows: DayTableCell[][],
): void {
  useHitTarget(canvasRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth, elHeight): Hit | null {
      const rows = gridRef.current?.axis({ section })
      const columns = gridRef.current?.axis({ pane: 'days' })

      if (!rows || !columns) {
        return null
      }

      const scale = computeScale(canvasRef.current, elWidth, elHeight)
      const row = rows.index(positionTop / scale.y)
      const { col, left, right } = computeColFromAxis(positionLeft / scale.x, elWidth / scale.x, columns, isRtl)
      const cell = cellRows[row]?.[col] // none in the space below the rows or beside the days

      return (cell && !cell.isInert) ? buildDayHit(
        dateProfile,
        cell,
        {
          left: left * scale.x,
          right: right * scale.x,
          top: rows.edge(row) * scale.y,
          bottom: rows.edge(row + 1) * scale.y,
        },
        () => getGridCellEl(canvasRef.current, row * cellRows[0].length + col),
      ) : null
    },
  })
}
