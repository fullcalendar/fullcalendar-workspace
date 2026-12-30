import { useMemo } from 'react'

export const ROW_BORDER_WIDTH = 1

/*
A cell measures its content, and FullGrid wants the height of the whole row, whose bottom border the
last row doesn't have
*/
export function useCellHeight(
  reportHeight: (height: number | null) => void,
  isLastRow: boolean,
): (height: number | null) => void {
  return useMemo(() => (height: number | null) => {
    reportHeight(height == null ? null : height + (isLastRow ? 0 : ROW_BORDER_WIDTH))
  }, [reportHeight, isLastRow])
}
