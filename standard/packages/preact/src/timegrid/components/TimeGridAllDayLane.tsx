import { DayGridRow, DayGridRowProps } from '../../daygrid/components/DayGridRow'
import { computeColFromPosition, getCellEl } from '../../day-table/grid-positions'
import { addDays } from '../../datelib/marker'
import { Hit } from '../../interactions/hit'
import { memo, useRef } from 'react'
import { useHitTarget } from '../../interactions/useHitTarget'

// TimeGridLayout converts automatic limits to a fixed row count, so this lane needs no more-link probe.
export const TimeGridAllDayLane = memo(function TimeGridAllDayLane(props: DayGridRowProps) {
  const rootElRef = useRef<HTMLElement | null>(null)
  const heightRef = useRef<number | null>(null)

  useHitTarget(rootElRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth): Hit | null {
      const colCount = props.cells.length
      const { col, left, right } = computeColFromPosition(
        positionLeft,
        elWidth,
        props.colWidth,
        colCount,
        isRtl,
      )
      const cell = props.cells[col]

      if (cell.isInert || cell.isDisabled) {
        return null
      }

      const cellStartDate = cell.date
      const cellEndDate = addDays(cellStartDate, 1)

      return {
        dateProfile: props.dateProfile,
        dateSpan: {
          kind: 'plain',
          range: {
            start: cellStartDate,
            end: cellEndDate,
          },
          allDay: true,
          ...cell.dateSpanProps,
        },
        getDayEl: () => getCellEl(rootElRef.current, col),
        rect: {
          left,
          right,
          top: 0,
          bottom: heightRef.current,
        },
      }
    },
  })

  return <DayGridRow {...props} rootElRef={rootElRef} heightRef={heightRef} />
})
