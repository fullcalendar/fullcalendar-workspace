import { UniformAxis } from '../../fullgrid/axis'
import { TimeSlatAxis, slatToSnap } from '../time-slat-meta'
import { PlainMs } from '../../datelib/marker'
import { ZonedMs } from '../../datelib/time-zone'
import { DayRange } from '../../datelib/date-range'
import { joinClassNames } from '../../util/html'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { Hit } from '../../interactions/hit'
import { memo, useRef } from 'react'
import { useHitTarget } from '../../interactions/useHitTarget'
import { computeColFromPosition, getCellEl } from '../../day-table/grid-positions'
import classNames from '../../styles.module.css'
import { TimeGridRange } from '../../day-table/time-grid-range'
import { TimeGridCol } from './TimeGridCol'

export interface TimeGridColsProps {
  dateProfile: DateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  cells: DayTableCell[]
  axis: TimeSlatAxis
  isStack: boolean // print stacks the events in flow, instead of positioning them (eventPrintLayout)
  role?: string
  className?: string

  // content
  fgEventSegsByCol: (TimeGridRange & EventRangeProps)[][]
  bgEventSegsByCol: (TimeGridRange & EventRangeProps)[][]
  businessHourSegsByCol: (TimeGridRange & EventRangeProps)[][]
  nowIndicatorSegsByCol: TimeGridRange[][]
  dateSelectionSegsByCol: (TimeGridRange & EventRangeProps)[][]
  eventDragByCol: SlicedEventInteraction<TimeGridRange>[]
  eventResizeByCol: SlicedEventInteraction<TimeGridRange>[]
  eventSelection: string

  // dimensions
  colWidth?: number
  slatHeight: number | undefined
  cellIsNarrow: boolean
  cellIsMicro: boolean
}

export const TimeGridCols = memo(function TimeGridCols(props: TimeGridColsProps) { // TODO: rename to TimeGridRow
  const rootElRef = useRef<HTMLElement | null>(null)

  useHitTarget(rootElRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth): Hit | null {
      const { dateProfile, cells, colWidth, slatHeight } = props

      const colCount = cells.length
      const { col, left, right } = computeColFromPosition(positionLeft, elWidth, colWidth, colCount, isRtl)
      const cell = cells[col]

      if (cell.isInert || cell.isDisabled) {
        return null
      }

      const axis = new UniformAxis(props.axis.slats.length, slatHeight)
      const hit = axis.hit(positionTop)
      if (!hit) {
        return null
      }
      const slatTop = axis.edge(hit.index)
      const snap = slatToSnap(props.axis, hit.index, hit.fraction)
      if (!snap) {
        return null
      }

      const snapHeight = slatHeight / props.axis.snapsPerSlot
      const snapTop = slatTop + snap.index * snapHeight
      const start = (cell.date + snap.startMs) as PlainMs
      const end = (cell.date + snap.endMs) as PlainMs

      return {
        dateProfile,
        dateSpan: {
          kind: 'plain',
          range: { start, end },
          allDay: false,
          ...cell.dateSpanProps,
        },
        getDayEl: () => getCellEl(rootElRef.current, col),
        // the snap cell, not the whole slot, so a drag that starts from the event's center starts in
        // the snap cell under the pointer (see HitDragging's processFirstCoord)
        rect: {
          left,
          right,
          top: snapTop,
          bottom: snapTop + snapHeight,
        },
      }
    },
  })

  return (
    <div
      role={props.role as any /* !!! */}
      className={joinClassNames(props.className, classNames.flexRow)}
      ref={rootElRef as any}
    >
      {props.cells.map((cell, col) => (
        <TimeGridCol
          key={cell.key}
          dateProfile={props.dateProfile}
          nowMs={props.nowMs}
          todayRange={props.todayRange}
          date={cell.date}
          isMajor={cell.isMajor}
          axis={props.axis}
          renderProps={cell.renderProps}
          attrs={cell.attrs}
          dateSpanProps={cell.dateSpanProps}
          isStack={props.isStack}
          borderStart={Boolean(col)}
          isNarrow={props.cellIsNarrow}
          isMicro={props.cellIsMicro}

          // content
          fgEventSegs={props.fgEventSegsByCol[col]}
          bgEventSegs={props.bgEventSegsByCol[col]}
          businessHourSegs={props.businessHourSegsByCol[col]}
          nowIndicatorSegs={props.nowIndicatorSegsByCol[col]}
          dateSelectionSegs={props.dateSelectionSegsByCol[col]}
          eventDrag={props.eventDragByCol[col]}
          eventResize={props.eventResizeByCol[col]}
          eventSelection={props.eventSelection}

          // dimensions
          width={props.colWidth}
          slatHeight={props.slatHeight}
        />
      ))}
    </div>
  )
})
