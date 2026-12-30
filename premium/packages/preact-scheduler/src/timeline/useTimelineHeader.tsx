import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  type GridTier,
  isArraysEqual,
  RefMap,
  setRef,
  useAfterSize,
  useIsomorphicLayoutEffect,
  useViewOptions,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { useMemo, useState, type Ref } from 'react'
import { SlotMetaProps } from './slot-meta'
import { TimelineDateProfile } from './timeline-date-profile'
import { TimelineHeaderCell } from './components/TimelineHeaderCell'

export interface TimelineHeaderInput extends SlotMetaProps {
  tDateProfile: TimelineDateProfile
  slotInnerWidthRef?: Ref<number> // the widest label of the innermost row
}

/*
The rows of a timeline's header, for the FullGrid pane whose columns are the slots. Each cell spans the
slots it's about
*/
export function useTimelineHeader(input: TimelineHeaderInput): GridTier<any>[] {
  const options = useViewOptions()
  const { tDateProfile } = input
  const { cellRows } = tDateProfile

  // of each row, as tall as its tallest label. a cell can be shorter than its label, for visual effect
  const [minHeights, setMinHeights] = useState<number[]>([])

  const scheduleInnerWidths = useAfterSize(() => {
    let max: number | null = null

    // Not all of the map's values. See innerWidthRefMap: it also retains labels of prior date ranges
    for (const cell of cellRows[cellRows.length - 1]) {
      const innerWidth = innerWidthRefMap.current.get(cell.key)
      if (innerWidth != null) {
        max = Math.max(max || 0, innerWidth)
      }
    }

    if (max != null) {
      setRef(input.slotInnerWidthRef, max)
    }
  })

  const scheduleInnerHeights = useAfterSize(() => {
    const newMinHeights = innerHeightRefMaps.map(({ current }) => Math.max(0, ...current.values()))

    setMinHeights((minHeights) => isArraysEqual(minHeights, newMinHeights) ? minHeights : newMinHeights)
  })

  // Remembers the widths of labels that virtualization has unmounted, so they still count toward
  // the slot width. Otherwise, slot width would depend on which labels are mounted, while which
  // labels are mounted depends on slot width. A widest label that only fits within the virtualized
  // window at narrower slots would widen the slots, unmount, narrow them, and mount again, forever.
  // A remembered width goes stale if the label's content changes while it's unmounted, such as with
  // a locale change, and slots stay too wide until it scrolls back into view.
  const [innerWidthRefMap] = useState(() => new RefMap<string, number>(scheduleInnerWidths, /* ignoreDeletes = */ true))
  const [innerHeightRefMaps] = useState<RefMap<string, number>[]>([]) // by row level

  // Labels that a prior visit to this range already measured don't report again
  useIsomorphicLayoutEffect(scheduleInnerWidths, [cellRows, input.slotInnerWidthRef])

  // the cell of each slot, by row
  const slotCellRows = useMemo(() => cellRows.map((cells) => {
    const slotCells = cells.flatMap((cell) => Array.from({ length: cell.colspan }, () => cell))

    return { slotCells, mergeBy: ({ index }: { index: number }) => slotCells[index]?.key }
  }), [cellRows])

  return slotCellRows.map(({ slotCells, mergeBy }, rowIndex) => {
    const rowLevel = cellRows.length - rowIndex - 1 // 0 is closest to the body
    const innerHeightRefMap = (innerHeightRefMaps[rowLevel] ??= new RefMap<string, number>(scheduleInnerHeights))

    return {
      id: String(rowLevel),
      className: joinClassNames(
        options.slotHeaderRowClass,
        classNames.contentBox,
        classNames.borderlessX,
        classNames.borderlessTop,
        !rowLevel && classNames.borderlessBottom,
      ),
      minHeight: minHeights[rowLevel],
      mergeBy,
      cell: ({ index }) => {
        const cell = slotCells[index]

        return cell && (
          <TimelineHeaderCell
            key={cell.key}
            cell={cell}
            rowLevel={rowLevel}
            dateProfile={input.dateProfile}
            tDateProfile={tDateProfile}
            todayRange={input.todayRange}
            nowDate={input.nowDate}
            nowMs={input.nowMs}
            isFirst={!index}
            innerWidthRef={rowLevel ? undefined : innerWidthRefMap.createRef(cell.key)}
            innerHeightRef={innerHeightRefMap.createRef(cell.key)}
          />
        )
      },
    }
  })
}
