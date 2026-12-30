import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { ZonedMs } from '../../datelib/time-zone'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { TimeGridRange } from '../../day-table/time-grid-range'
import { RowConfig } from '../../day-table/header-tier'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { SlicedCoordRange } from '../../event-segs/coord-range'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { ScrollerInterface } from '../../scrollgrid/scroller-types'
import { createGridScroller } from '../../scrollgrid/grid-scroller'
import { getIsHeightAuto, getFooterScrollbarSticky, getTableHeaderSticky } from '../../scrollgrid/layout-options'
import { generateClassName } from '../../render-hook/render-hook-types'
import { memo, useCallback, useMemo, useRef, useState, type Ref } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useLatest } from '../../hooks/useLatest'
import { KeyboardGridContext } from '../../context/keyboard-grid'
import { useViewContext } from '../../context/useViewContext'
import { useViewOptions } from '../../context/useGranularContexts'
import { setRef } from '../../util/vdom'
import classNames from '../../styles.module.css'
import { computeCellDensity } from '../../day-table/column-sizing'
import { buildDayAttrs, useDayColumns } from '../../day-table/day-columns'
import { buildDayHeaderRowClass, buildDayHeaderView } from '../../day-table/day-header-view'
import { computeViewBorderless } from '../../views/view-borderless'
import { Grid, type GridHandle, type Layout, type PaneLane, type ColumnGroup } from '../../fullgrid'
import { TimeSlatMeta } from '../time-slat-meta'
import { useTimeHits } from '../useTimeHits'
import { TimeGridAllDay } from './TimeGridAllDay'
import { TimeGridCol } from './TimeGridCol'
import { TimeGridNowIndicatorArrow } from './TimeGridNowIndicatorArrow'
import { TimeGridSlatHeader } from './TimeGridSlatHeader'
import { TimeGridSlatLane } from './TimeGridSlatLane'
import { TimeGridWeekNumber } from './TimeGridWeekNumber'
import { computeNowIndicatorDayDate } from './time-geometry'
import { computeTimeGridPrintMode } from '../print-mode'

export interface TimeGridLayoutGridProps {
  labelId: string | undefined
  labelStr: string | undefined

  dateProfile: DateProfile
  nowDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  cells: DayTableCell[]
  slatMetas: TimeSlatMeta[]
  forPrint: boolean

  // header content
  headerTiers: RowConfig<any, { text: string, isDisabled: boolean }>[]

  // all-day content
  fgEventSegs: (SlicedCoordRange & EventRangeProps)[]
  bgEventSegs: (SlicedCoordRange & EventRangeProps)[]
  businessHourSegs: (SlicedCoordRange & EventRangeProps)[]
  dateSelectionSegs: (SlicedCoordRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<SlicedCoordRange> | null
  eventResize: SlicedEventInteraction<SlicedCoordRange> | null
  dayMaxEvents: boolean | number
  dayMaxEventRows: boolean | number

  // timed content
  fgEventSegsByCol: (TimeGridRange & EventRangeProps)[][]
  bgEventSegsByCol: (TimeGridRange & EventRangeProps)[][]
  businessHourSegsByCol: (TimeGridRange & EventRangeProps)[][]
  nowIndicatorSegsByCol: TimeGridRange[][]
  dateSelectionSegsByCol: (TimeGridRange & EventRangeProps)[][]
  eventDragByCol: SlicedEventInteraction<TimeGridRange>[]
  eventResizeByCol: SlicedEventInteraction<TimeGridRange>[]

  // universal content
  eventSelection: string

  // refs
  dayScrollerRef: Ref<ScrollerInterface>
  timeScrollerRef: Ref<ScrollerInterface>
  slatHeightRef: Ref<number>

  // dimensions
  dayMinWidth: number | undefined

  // handlers
  onScrollRange: () => void // how far it can scroll might have changed
}

/*
The TimeGrid layout. FullGrid owns the panes, sizes and scrolling, and tells screen readers about rows
and cells: the axis is a fitted pane, and the days are the columns of the other one. The all-day row has
a cell for each. The slots are equal rows of a body, where every day is a lane across all of them.
In print, either everything keeps its position (a page can break anywhere), or the events are stacked,
without the slots
*/
export const TimeGridLayoutGrid = memo(function TimeGridLayoutGrid(props: TimeGridLayoutGridProps) {
  const { options, baseId } = useViewContext()
  const { cells, slatMetas, headerTiers, dayMinWidth, nowDate, todayRange, forPrint } = props
  const isStack = computeTimeGridPrintMode(forPrint, options.eventPrintLayout) === 'stack'

  // what the cells need to know about the columns. undefined sizes until they're measured
  const computeColumns = ({ layout }: { layout?: Layout }) => {
    const days = layout?.panes.days
    const colWidth = days?.x.edge(1)

    return {
      viewportWidth: days?.width,
      // columns fill their pane by themselves, unless they're wider than it
      colWidth: days && days.x.total > days.width + 0.5 ? colWidth : undefined,
      // without a dayMinWidth the axis counts too. its labels depend on the density, which can't depend on them
      ...computeCellDensity(
        dayMinWidth || !days ? colWidth : (layout.panes.axis.width + days.width) / cells.length,
        options,
      ),
    }
  }

  const hasWeekNumber = (rowConfig: RowConfig<any>) => options.weekNumbers && rowConfig.isDateRow
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)
  const nowIndicatorDayDate = (!forPrint && options.nowIndicator)
    ? computeNowIndicatorDayDate(nowDate, props.nowIndicatorSegsByCol, cells)
    : undefined

  const dayColumns = useDayColumns(
    cells.map((cell) => cell.key),
    dayMinWidth,
    useCallback((col) => buildDayAttrs(cells[col], todayRange), [cells, todayRange]),
  )
  const columnGroups = useMemo((): ColumnGroup<any>[] => [
    {
      id: 'axis',
      width: 'fit',
      // describes the days' cells, and has nothing to act on
      columns: [{ id: 'axis', width: 'fit', rowHeader: true, focusable: false }],
      dividerAfter: {
        className: ({ kind }) => generateClassName(options.slotHeaderDividerClass, {
          inTableHeader: kind === 'head',
          options: { dayMinWidth },
        }) || '',
      },
    },
    {
      id: 'days',
      columns: dayColumns,
    },
  ], [dayColumns, dayMinWidth, options.slotHeaderDividerClass])

  const gridRef = useRef<GridHandle | null>(null)
  const timeCanvasRef = useRef<HTMLDivElement | null>(null)
  useTimeHits(timeCanvasRef, gridRef, props.dateProfile, cells)

  const [handleReady] = useState(() => {
    const timeScroller = createGridScroller({ section: 'time' })
    const dayScroller = createGridScroller({ pane: 'days' })

    return (grid: GridHandle | null) => {
      gridRef.current = grid
      timeScroller.attach(grid)
      dayScroller.attach(grid)
      // time first: scrolling to a time resets the days
      setRef(props.timeScrollerRef, (grid && timeScroller) as ScrollerInterface)
      setRef(props.dayScrollerRef, (grid && dayScroller) as ScrollerInterface)
    }
  })

  const buildFillerClass = (inTableHeader: boolean) => (place: 'bottom' | 'end') => joinClassNames(
    generateClassName(options.fillerClass, { inTableHeader }),
    place === 'end' ? classNames.borderlessY : classNames.borderlessX,
    place === 'end' ? classNames.borderlessEnd : classNames.borderlessBottom,
  )

  return (
    <Grid
      bare
      semantics
      navigation='cells' // a day is one, whatever the slots
      id={baseId + 'grid'}
      label={props.labelStr}
      labelledBy={props.labelId}
      print={forPrint}
      columnGroups={columnGroups}
      direction={options.direction}
      height={verticalScrolling ? 'auto' : undefined}
      className={verticalScrolling ? classNames.liquid : ''}
      stickyScrollbar={getFooterScrollbarSticky(options)}
      onReady={handleReady}
      onLayout={() => queueMicrotask(props.onScrollRange)} // once it's drawn
    >
      {options.dayHeaders && (
        <Grid.Group
          kind='head'
          // the positioned events would cover it in Chrome
          repeat={false}
          className={joinClassNames(
            generateClassName(options.tableHeaderClass, {
              isSticky: tableHeaderSticky,
              borderlessX,
              borderlessTop,
              borderlessBottom,
              multiMonthColumns: 0,
            }),
            !forPrint && classNames.flexCol, // there it's part of a table
            tableHeaderSticky && classNames.tableHeaderSticky,
            classNames.z1,
          )}
        >
          {headerTiers.map((rowConfig, tierNum) => (
            <Grid.Head
              key={tierNum}
              id={'head-' + tierNum}
              height='content'
              fillerClassName={buildFillerClass(true)}
              dividerAfter={tierNum === headerTiers.length - 1 ? {
                className: generateClassName(options.dayHeaderDividerClass, {
                  isSticky: tableHeaderSticky,
                  multiMonthColumns: 0,
                  options: { allDaySlot: Boolean(options.allDaySlot) },
                }),
              } : undefined}
              views={{
                axis: {
                  tiers: [{
                    id: 'axis',
                    className: buildDayHeaderRowClass(options.dayHeaderRowClass, headerTiers.length - tierNum - 1),
                    plain: () => !hasWeekNumber(rowConfig), // is empty so can't be columnheader
                    cell: ({ reportWidth, ...area }) => hasWeekNumber(rowConfig) && (
                      <TimeGridWeekNumber
                        dateProfile={props.dateProfile}
                        innerWidthRef={reportWidth}
                        isNarrow={computeColumns(area).cellIsNarrow}
                      />
                    ),
                  }],
                },
                days: buildDayHeaderView(
                  rowConfig,
                  options.dayHeaderRowClass,
                  headerTiers.length - tierNum - 1,
                  computeColumns,
                ),
              }}
            />
          ))}
        </Grid.Group>
      )}
      <KeyboardGridContext.Provider value>
        <Grid.Group
          kind='body'
          className={joinClassNames(
            generateClassName(options.tableBodyClass, {
              borderlessX,
              borderlessTop,
              borderlessBottom,
              multiMonthColumns: 0,
            }),
            !forPrint && classNames.flexCol,
            classNames.isolate,
            classNames.z0,
          )}
        >
          {options.allDaySlot && (
            <TimeGridAllDay
              {...props}
              gridRef={gridRef}
              fillerClassName={buildFillerClass(false)}
              computeColumns={computeColumns}
            />
          )}
          <Grid.Body<TimeSlatMeta>
            id='time'
            rows={slatMetas}
            rowKey='key'
            rowHeight='uniform'
            expandRows={options.expandRows}
            height={verticalScrolling ? FILL : undefined}
            className={classNames.z0}
            rowLabel='time' // one row for screen readers. TimeGridAxis has its text
            fillerClassName={buildFillerClass(false)}
            views={{
              axis: {
                paneLane: (area) => (
                  <TimeGridAxis
                    {...area}
                    slatMetas={slatMetas}
                    isStack={isStack}
                    isNarrow={computeColumns(area).cellIsNarrow}
                  >
                    {nowIndicatorDayDate != null && (
                      <TimeGridNowIndicatorArrow
                        nowDate={nowDate}
                        dayDate={nowIndicatorDayDate}
                        dateProfile={props.dateProfile}
                        totalHeight={area.y.total}
                      />
                    )}
                  </TimeGridAxis>
                ),
              },
              days: {
                canvasRef: timeCanvasRef,
                background: isStack ? undefined : (area) => (
                  <TimeGridSlots
                    slatMetas={slatMetas}
                    slatHeight={area.y.edge(1)}
                    slatHeightRef={(area.layout && !forPrint) ? props.slatHeightRef : undefined}
                  />
                ),
                attrs: ({ index }) => buildDayAttrs(cells[index], todayRange),
                columnLane: ({ index, ...area }) => {
                  const cell = cells[index]
                  const { cellIsNarrow, cellIsMicro } = computeColumns(area)

                  return (
                    <TimeGridCol
                      dateProfile={props.dateProfile}
                      nowMs={props.nowMs}
                      todayRange={todayRange}
                      date={cell.date}
                      isMajor={cell.isMajor}
                      slatCnt={slatMetas.length}
                      renderProps={cell.renderProps}
                      attrs={cell.attrs}
                      label={cell.label}
                      dateSpanProps={cell.dateSpanProps}
                      isStack={isStack}
                      borderStart={Boolean(index)}
                      isNarrow={cellIsNarrow}
                      isMicro={cellIsMicro}

                      // content
                      fgEventSegs={props.fgEventSegsByCol[index]}
                      bgEventSegs={props.bgEventSegsByCol[index]}
                      businessHourSegs={props.businessHourSegsByCol[index]}
                      nowIndicatorSegs={props.nowIndicatorSegsByCol[index]}
                      dateSelectionSegs={props.dateSelectionSegsByCol[index]}
                      eventDrag={props.eventDragByCol[index]}
                      eventResize={props.eventResizeByCol[index]}
                      eventSelection={props.eventSelection}

                      // dimensions
                      height={(forPrint && !isStack) ? area.y.total : undefined}
                      slatHeight={area.y.edge(1)}
                    />
                  )
                },
              },
            }}
          />
        </Grid.Group>
      </KeyboardGridContext.Provider>
    </Grid>
  )
})

const FILL = { grow: 1 }

interface TimeGridAxisProps extends PaneLane {
  slatMetas: TimeSlatMeta[]
  isStack: boolean
  isNarrow: boolean
  children: any
}

/*
The slot labels. Each reports its size to the grid, which fits the axis to the widest and every slot to
the tallest. In print they're positioned, like the events, so that both break across pages the same way
*/
function TimeGridAxis(props: TimeGridAxisProps) {
  const { slatMetas, y, reporter, print, isStack } = props
  const { slotMinHeight = 0, timedText } = useViewOptions()

  const heightRefs = useMemo(
    () => slatMetas.map((_slatMeta, i) => (height: number | null) => {
      reporter(i).reportHeight(height == null ? null : Math.max(height + 1, slotMinHeight)) // +1 for the border
    }),
    [slatMetas, slotMinHeight],
  )

  return (
    <div
      className={classNames.rel} // for TimeGridNowIndicatorArrow
      style={{ height: (print && !isStack) ? y.total : undefined }}
    >
      <div className={classNames.srOnly}>{timedText}</div>
      <div aria-hidden className={joinClassNames(classNames.flexCol, print && classNames.fillX)}>
        {!isStack && slatMetas.map((slatMeta, i) => (
          <TimeGridSlatHeader
            {...slatMeta /* FYI doesn't need isoTimeStr */}
            key={slatMeta.key}
            innerWidthRef={reporter(i).reportWidth}
            innerHeightRef={heightRefs[i]}
            borderTop={Boolean(i)}
            isNarrow={props.isNarrow}
            height={y.edge(1)}
          />
        ))}
      </div>
      {props.children}
    </div>
  )
}

interface TimeGridSlotsProps {
  slatMetas: TimeSlatMeta[]
  slatHeight: number
  slatHeightRef: Ref<number> | undefined
}

/*
The slot lines, behind the days
*/
function TimeGridSlots({ slatMetas, slatHeight, slatHeightRef }: TimeGridSlotsProps) {
  useSlatHeightReport(slatHeightRef && slatHeight, slatHeightRef)

  return (
    <div className={classNames.flexCol}>
      {slatMetas.map((slatMeta, i) => (
        <div
          key={slatMeta.key}
          className={classNames.flexRow}
          style={{ height: slatHeight }}
        >
          <TimeGridSlatLane
            {...slatMeta /* FYI doesn't need isoTimeStr */}
            key={slatMeta.key}
            borderTop={Boolean(i)}
          />
        </div>
      ))}
    </div>
  )
}

/*
Reports the slat height to the layout shell, which scrolls to a time with it. After each commit
that changes it, and null on unmount
*/
function useSlatHeightReport(slatHeight: number | undefined, slatHeightRef: Ref<number> | undefined): void {
  const reportedRef = useRef<number | undefined>(undefined)
  const targetRef = useLatest(slatHeightRef)

  useIsomorphicLayoutEffect(() => {
    if (reportedRef.current !== slatHeight) {
      setRef(slatHeightRef, reportedRef.current = slatHeight)
    }
  })

  useIsomorphicLayoutEffect(() => () => {
    reportedRef.current = undefined
    setRef(targetRef.current, null)
  }, [])
}
