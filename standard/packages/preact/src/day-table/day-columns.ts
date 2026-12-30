import { useMemo } from 'react'
import { rangeContainsMarker, type DayRange } from '../datelib/date-range'
import { COL_BORDER_WIDTH } from '../layout/border-widths'
import { type Column } from '../fullgrid'
import { type DayTableCell } from './day-grid-range'

/*
What a day's cell or lane tells screen readers. FullGrid gives it the role and the position
*/
export function buildDayAttrs(cell: DayTableCell, todayRange: DayRange) {
  return {
    'aria-disabled': cell.isDisabled || cell.isInert || undefined,
    'aria-current': !cell.isDisabled && rangeContainsMarker(todayRange, cell.date) ? 'date' : undefined,
  }
}

/*
FullGrid's columns for days. They share the width without the border that every day but the first
starts with, as flex items would, so the header's cells line up with them
*/
export function useDayColumns<Row>(
  keys: string[],
  dayMinWidth: number | undefined,
  attrs: (col: number, row: Row) => ReturnType<typeof buildDayAttrs>, // stable
): Column<Row>[] {
  const keyStr = JSON.stringify(keys)

  return useMemo(() => keys.map((id, col) => ({
    id,
    width: { basis: col ? COL_BORDER_WIDTH : 0, min: dayMinWidth || 0, grow: 1 },
    attrs: ({ row }) => attrs(col, row),
  })), [keyStr, dayMinWidth, attrs])
}
