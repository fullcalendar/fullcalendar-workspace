import { memo, useMemo, useRef, useState } from 'react'
import { joinClassNames } from '../../util/html'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { useViewOptions } from '../../context/useGranularContexts'
import { useHitTarget } from '../../interactions/useHitTarget'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { Hit } from '../../interactions/hit'
import { DayTableCell, DayGridRange } from '../../day-table/day-grid-range'
import { RefMap } from '../../util/RefMap'
import { getIsHeightAuto } from '../../scrollgrid/layout-options'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { ViewOptionsRefined } from '../../options/options'
import { splitSegsByRow, splitInteractionByRow } from '../day-row-range'
import { DayGridRow } from './DayGridRow'
import { buildDayHit } from '../../day-table/useDayHits'
import { computeColFromPosition, computeRowFromPosition, getCellEl, getRowEl } from '../../day-table/grid-positions'
import classNames from '../../styles.module.css'
import { MoreLinkProbe } from './MoreLinkProbe'
import { resolveDayGridPlacementMode } from '../seg-placement-adapter'

// what a grid of days shows, in all of its rows
export interface DayGridContentProps {
  fgEventSegs: (DayGridRange & EventRangeProps)[]
  bgEventSegs: (DayGridRange & EventRangeProps)[]
  businessHourSegs: (DayGridRange & EventRangeProps)[]
  dateSelectionSegs: (DayGridRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<DayGridRange> | null
  eventResize: SlicedEventInteraction<DayGridRange> | null
}

export interface DayGridRowsProps extends DayGridContentProps {
  dateProfile: DateProfile
  todayRange: DayRange
  cellRows: DayTableCell[][]
  className?: string

  dayMaxEvents?: number | boolean
  dayMaxEventRows?: number | boolean

  eventSelection: string

  // dimensions
  visibleWidth?: number // for row min-height
  cellIsNarrow: boolean
  cellIsMicro: boolean
}

/*
Rows of days outside of a FullGrid. For MultiMonth's months on screen
*/
export const DayGridRows = memo(function DayGridRows(props: DayGridRowsProps) {
  let options = useViewOptions()
  let { cellRows } = props
  let rowCount = cellRows.length
  let [moreLinkHeight, setMoreLinkHeight] = useState<number | undefined>(undefined)
  let rootElRef = useRef<HTMLDivElement | null>(null)

  let [rowHeightRefMap] = useState(() => new RefMap<string, number>())

  // Will cause rows to not be reused across months
  let firstCellKey = cellRows[0]?.[0]?.key || ''

  let rowContents = useDayGridRowContents(props, rowCount)

  let isHeightAuto = getIsHeightAuto(options)
  let rowHeightsRedistribute = !isHeightAuto

  let rowBasis = computeRowBasis(
    props.visibleWidth,
    rowCount,
    isHeightAuto,
    options,
  )

  const needsMoreLinkProbe = resolveDayGridPlacementMode(
    props.dayMaxEvents,
    props.dayMaxEventRows,
  ) === 'auto'

  useHitTarget(rootElRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth): Hit | null {
      const colCount = props.cellRows[0].length
      const { col, left, right } = computeColFromPosition(
        positionLeft,
        elWidth,
        colCount,
        isRtl,
      )
      const { row, top, bottom } = computeRowFromPosition(
        positionTop,
        props.cellRows,
        rowHeightRefMap.current,
      )
      const cell = props.cellRows[row]?.[col] // none below the rows' measured heights, until a grown row is measured

      if (!cell || cell.isInert) {
        return null
      }

      return buildDayHit(
        props.dateProfile,
        cell,
        { left, right, top, bottom },
        () => getCellEl(getRowEl(rootElRef.current, row), col),
      )
    },
  })

  return (
    <>
      <div
        role='rowgroup'
        className={joinClassNames(props.className, classNames.flexCol)}
        ref={rootElRef}
      >
        {cellRows.map((cells, row) => (
          <DayGridRow
            key={firstCellKey + ':' + cells[0].key}
            dateProfile={props.dateProfile}
            todayRange={props.todayRange}
            cells={cells}
            cellIsNarrow={props.cellIsNarrow}
            cellIsMicro={props.cellIsMicro}
            showDayNumbers={rowCount > 1}
            showWeekNumbers={rowCount > 1 && options.weekNumbers}
            forPrint={false}
            borderBottom={row < rowCount - 1}

            // if not auto-height, distribute height of container somewhat evently to rows
            className={rowHeightsRedistribute ? classNames.grow : undefined}

            // content
            {...rowContents[row]}
            eventSelection={props.eventSelection}
            dayMaxEvents={props.dayMaxEvents}
            dayMaxEventRows={props.dayMaxEventRows}

            // dimensions
            basis={rowBasis}
            moreLinkHeight={moreLinkHeight}

            // refs
            heightRef={rowHeightRefMap.createRef(cells[0].key)}
          />
        ))}
      </div>
      {needsMoreLinkProbe && (
        <MoreLinkProbe isNarrow={props.cellIsNarrow} isMicro={props.cellIsMicro} onHeight={setMoreLinkHeight} />
      )}
    </>
  )
})

// Utils
// -------------------------------------------------------------------------------------------------

/*
What each row shows
*/
export function useDayGridRowContents(props: DayGridContentProps, rowCount: number) {
  const fgEventSegs = useMemo(() => splitSegsByRow(props.fgEventSegs, rowCount), [props.fgEventSegs, rowCount])
  const bgEventSegs = useMemo(() => splitAllDaySegsByRow(props.bgEventSegs, rowCount), [props.bgEventSegs, rowCount])
  const businessHourSegs = useMemo(
    () => splitSegsByRow(props.businessHourSegs, rowCount),
    [props.businessHourSegs, rowCount],
  )
  const dateSelectionSegs = useMemo(
    () => splitSegsByRow(props.dateSelectionSegs, rowCount),
    [props.dateSelectionSegs, rowCount],
  )
  const eventDrag = useMemo(() => splitInteractionByRow(props.eventDrag, rowCount), [props.eventDrag, rowCount])
  const eventResize = useMemo(() => splitInteractionByRow(props.eventResize, rowCount), [props.eventResize, rowCount])

  return fgEventSegs.map((_, row) => ({
    fgEventSegs: fgEventSegs[row],
    bgEventSegs: bgEventSegs[row],
    businessHourSegs: businessHourSegs[row],
    dateSelectionSegs: dateSelectionSegs[row],
    eventDrag: eventDrag[row],
    eventResize: eventResize[row],
  }))
}

function isSegAllDay(seg: EventRangeProps): boolean {
  return seg.eventRange.def.allDay
}

function splitAllDaySegsByRow<S extends DayGridRange & EventRangeProps>(segs: S[], rowCnt: number): S[][] {
  return splitSegsByRow(segs.filter(isSegAllDay), rowCnt)
}

/*
Amount of height a row should consume prior to expanding
We don't want to use min-height with flexbox because we leverage min-height:auto,
which yields value based on natural height of events
*/
export function computeRowBasis(
  visibleWidth: number | undefined, // should INCLUDE any scrollbar width to avoid oscillation
  rowCount: number,
  isHeightAuto: boolean,
  options: ViewOptionsRefined,
): number {
  if (visibleWidth != null) {
    // ensure a consistent row min-height modelled after a month with 6 rows respecting aspectRatio
    // will result in same minHeight regardless of weekends, dayMinWidth, height:auto
    const rowBasis = visibleWidth / options.aspectRatio / 6

    // don't give minHeight when single-month non-auto-height
    // TODO: better way to detect this with DateProfile?
    return (rowCount > 6 || isHeightAuto) ? rowBasis : 0
  }

  return 0
}
