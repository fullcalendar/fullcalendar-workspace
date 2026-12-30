import { memo, useState, type Ref } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import { PlainMs, DateProfile, RefMap, setRef, useLatest, useViewOptions, useAfterSize, DayRange, ZonedMs, useIsomorphicLayoutEffect } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile, TimelineHeaderCellData } from '../timeline-date-profile'
import { TimelineHeaderCell } from './TimelineHeaderCell'

export interface TimelineHeaderRowProps {
  className?: string
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  rowLevel: number // 0 is closest to divider (like "ground floor")
  cells: TimelineHeaderCellData[]

  // virtualization (optional)
  insetInlineStart?: number // needs position:relative
  cellStartIndex?: number
  cellCount?: number
  width?: number

  // ref
  innerHeightRef?: Ref<number>
  innerWidthRef?: Ref<number>

  // dimensions
  slotWidth: number | undefined
    // pairs with each cell.colspan to determine header-cell width
    // TODO: rename to slatWidth?
}

export const TimelineHeaderRow = memo(function TimelineHeaderRow(props: TimelineHeaderRowProps) {
  const options = useViewOptions()
  const [innerHeight, setInnerHeight] = useState<number | null | undefined>(undefined)
  const propsRef = useLatest(props)

  const { cellStartIndex = 0, cellCount } = props
  const cells = cellStartIndex || cellCount !== undefined
    ? props.cells.slice(cellStartIndex, cellCount == null ? undefined : cellStartIndex + cellCount)
    : props.cells

  const scheduleInnerWidths = useAfterSize(() => {
    const innerWidthMap = innerWidthRefMap.current
    let max: number | null = null

    // Not all of the map's values. See innerWidthRefMap: it also retains labels of prior date ranges
    for (const cell of props.cells) {
      const innerWidth = innerWidthMap.get(cell.key)
      if (innerWidth != null) {
        max = Math.max(max || 0, innerWidth)
      }
    }

    setRef(props.innerWidthRef, max)
  })

  const scheduleInnerHeights = useAfterSize(() => {
    let max: number | null = null

    for (const innerHeight of innerHeightRefMap.current.values()) {
      max = Math.max(max || 0, innerHeight)
    }

    // TODO: ensure not equal?
    setRef(props.innerHeightRef, max)
    setInnerHeight(max)
  })

  // Remembers the widths of labels that virtualization has unmounted, so they still count toward
  // the slot width. Otherwise, slot width would depend on which labels are mounted, while which
  // labels are mounted depends on slot width. A widest label that only fits within the virtualized
  // window at narrower slots would widen the slots, unmount, narrow them, and mount again, forever.
  // A remembered width goes stale if the label's content changes while it's unmounted, such as with
  // a locale change, and slots stay too wide until it scrolls back into view.
  const [innerWidthRefMap] = useState(() => new RefMap<string, number>(scheduleInnerWidths, /* ignoreDeletes = */ true))
  const [innerHeightRefMap] = useState(() => new RefMap<string, number>(scheduleInnerHeights))

  // On returning to a measured range, unchanged widths won't trigger the map's callback.
  // If any mounted label is new, let ResizeObserver report first. A partial set of widths
  // could shrink the canvas and clamp the scroll position.
  useIsomorphicLayoutEffect(() => {
    if (props.innerWidthRef && cells.every((cell) => innerWidthRefMap.current.has(cell.key))) {
      scheduleInnerWidths()
    }
  }, [props.innerWidthRef, props.cells, scheduleInnerWidths])

  useIsomorphicLayoutEffect(() => () => {
    setRef(propsRef.current.innerWidthRef, null)
    setRef(propsRef.current.innerHeightRef, null)
  }, [])

  return (
    <div
      className={joinClassNames(
        props.className,
        options.slotHeaderRowClass,
        classNames.flexRow,
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.rowLevel && classNames.borderlessBottom, // last row
      )}
      style={{
        insetInlineStart: props.insetInlineStart,
        width: props.width,

        // we assign height because we allow cells to have distorted heights for visual effect
        // but we still want to keep the overall extrenal mass
        height: innerHeight,
      }}
    >
      {cells.map((cell, cellI) => {
        // TODO: make this part of the cell obj?
        // TODO: rowUnit seems wrong sometimes. says 'month' when it should be day
        // TODO: rowUnit is relevant to whole row. put it on a row object, not the cells
        // TODO: use rowUnit to key the Row itself?
        const key = cell.key

        return (
          <TimelineHeaderCell
            key={key}
            cell={cell}
            rowLevel={props.rowLevel}
            dateProfile={props.dateProfile}
            tDateProfile={props.tDateProfile}
            todayRange={props.todayRange}
            nowDate={props.nowDate}
            nowMs={props.nowMs}
            isFirst={cellStartIndex + cellI === 0}

            // refs
            innerWidthRef={props.innerWidthRef && innerWidthRefMap.createRef(key)}
            innerHeightRef={innerHeightRefMap.createRef(key)}

            // dimensions
            slotWidth={props.slotWidth}
          />
        )
      })}
    </div>
  )
})
