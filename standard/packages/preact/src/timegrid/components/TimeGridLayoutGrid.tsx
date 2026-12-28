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
import { memo, useMemo, useRef, useState, type Ref } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useLatest } from '../../hooks/useLatest'
import { useViewOptions } from '../../context/useGranularContexts'
import { setRef } from '../../util/vdom'
import classNames from '../../styles.module.css'
import { DayGridHeaderRow } from '../../daygrid/components/DayGridHeaderRow'
import { computeCellDensity } from '../../day-table/column-sizing'
import { computeViewBorderless } from '../../views/view-borderless'
import { Grid, type GridHandle, type Layout, type PaneLane, type Pane } from '../../fullgrid'
import { TimeSlatMeta } from '../time-slat-meta'
import { TimeGridAllDayHeader } from './TimeGridAllDayHeader'
import { TimeGridAllDayLane } from './TimeGridAllDayLane'
import { TimeGridAxisEmpty } from './TimeGridAxisEmpty'
import { TimeGridCols } from './TimeGridCols'
import { TimeGridNowIndicatorArrow } from './TimeGridNowIndicatorArrow'
import { TimeGridSlatHeader } from './TimeGridSlatHeader'
import { TimeGridSlatLane } from './TimeGridSlatLane'
import { TimeGridWeekNumber } from './TimeGridWeekNumber'
import { computeNowIndicatorDayDate } from './time-geometry'
import { computeTimeGridPrintMode } from '../print-mode'

export interface TimeGridLayoutGridProps {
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
The TimeGrid layout. FullGrid owns the panes, sizes and scrolling: the axis is a fitted pane, the days
are the other one, and the slots are equal rows of a body. The cells are the calendar's own.
In print, either everything keeps its position (a page can break anywhere), or the events are stacked,
without the slots
*/
export const TimeGridLayoutGrid = memo(function TimeGridLayoutGrid(props: TimeGridLayoutGridProps) {
  const options = useViewOptions()
  const { cells, slatMetas, headerTiers, dayMinWidth, nowDate, forPrint } = props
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

  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)
  const nowIndicatorDayDate = (!forPrint && options.nowIndicator)
    ? computeNowIndicatorDayDate(nowDate, props.nowIndicatorSegsByCol, cells)
    : undefined
  const firstBodyRowIndex = options.dayHeaders ? headerTiers.length + 1 : 1

  const panes = useMemo((): Pane<any>[] => [
    {
      id: 'axis',
      width: 'fit',
      columns: [{ id: 'axis', width: 'fit' }],
      dividerAfter: {
        className: ({ kind }) => generateClassName(options.slotHeaderDividerClass, {
          inTableHeader: kind === 'head',
          options: { dayMinWidth },
        }) || '',
      },
    },
    {
      id: 'days',
      columns: cells.map((cell) => ({ id: cell.key, width: { min: dayMinWidth || 0, grow: 1 } })),
    },
  ], [cells, dayMinWidth, options.slotHeaderDividerClass])

  const [handleReady] = useState(() => {
    const timeScroller = createGridScroller({ section: 'time' })
    const dayScroller = createGridScroller({ pane: 'days' })

    return (grid: GridHandle | null) => {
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
      print={forPrint}
      panes={panes}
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
          attrs={ROWGROUP_ATTRS}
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
              attrs={{ role: 'row', 'aria-rowindex': tierNum + 1 }}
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
                  rowLane: ({ reporter, ...area }) => (
                    <div
                      className={joinClassNames(
                        options.dayHeaderRowClass,
                        classNames.flexRow,
                        classNames.contentBox,
                        classNames.borderlessX,
                        classNames.borderlessTop,
                        tierNum === headerTiers.length - 1 && classNames.borderlessBottom,
                      )}
                    >
                      {(options.weekNumbers && rowConfig.isDateRow) ? (
                        <TimeGridWeekNumber
                          dateProfile={props.dateProfile}
                          innerWidthRef={reporter(0).reportWidth}
                          width={undefined}
                          isLiquid
                          isNarrow={computeColumns(area).cellIsNarrow}
                        />
                      ) : (
                        <TimeGridAxisEmpty
                          width={undefined}
                          isLiquid
                        />
                      )}
                    </div>
                  ),
                },
                days: {
                  rowLane: (area) => (
                    <DayGridHeaderRow
                      {...rowConfig}
                      borderBottom={tierNum < headerTiers.length - 1}
                      {...computeColumns(area)}
                      rowLevel={headerTiers.length - tierNum - 1}
                    />
                  ),
                },
              }}
            />
          ))}
        </Grid.Group>
      )}
      <Grid.Group
        kind='body'
        attrs={ROWGROUP_ATTRS}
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
            <Grid.Body
              id='all-day'
              rows={ALL_DAY_ROWS}
              rowKey='key'
              rowHeight='content'
              className={classNames.z1}
              attrs={{ role: 'row', 'aria-rowindex': firstBodyRowIndex }}
              fillerClassName={buildFillerClass(false)}
              dividerAfter={{ className: joinClassNames(options.allDayDividerClass, classNames.z2) }}
              views={{
                axis: {
                  rowLane: ({ reporter, ...area }) => (
                    <TimeGridAllDayHeader
                      width={undefined}
                      innerWidthRef={reporter(0).reportWidth}
                      isNarrow={computeColumns(area).cellIsNarrow}
                    />
                  ),
                },
                days: {
                  rowLane: (area) => (
                    <TimeGridAllDayLane
                      dateProfile={props.dateProfile}
                      todayRange={props.todayRange}
                      cells={cells}
                      showDayNumbers={false}
                      forPrint={forPrint}
                      className={classNames.borderless}

                      // content
                      fgEventSegs={props.fgEventSegs}
                      bgEventSegs={props.bgEventSegs}
                      businessHourSegs={props.businessHourSegs}
                      dateSelectionSegs={props.dateSelectionSegs}
                      eventSelection={props.eventSelection}
                      eventDrag={props.eventDrag}
                      eventResize={props.eventResize}
                      dayMaxEvents={props.dayMaxEvents}
                      dayMaxEventRows={props.dayMaxEventRows}

                      // dimensions
                      {...computeColumns(area)}
                    />
                  ),
                },
              }}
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
          attrs={{ role: 'row', 'aria-rowindex': firstBodyRowIndex + (options.allDaySlot ? 1 : 0) }}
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
              paneLane: (area) => (
                <TimeGridSlots
                  slatMetas={slatMetas}
                  slatHeight={area.y.edge(1)}
                  slatHeightRef={(area.layout && !forPrint) ? props.slatHeightRef : undefined}
                  forPrint={forPrint}
                  isStack={isStack}
                >
                  <TimeGridCols
                    dateProfile={props.dateProfile}
                    nowMs={props.nowMs}
                    todayRange={props.todayRange}
                    cells={cells}
                    slatCnt={slatMetas.length}
                    isStack={isStack}
                    className={isStack ? '' : classNames.fill}

                    // content
                    fgEventSegsByCol={props.fgEventSegsByCol}
                    bgEventSegsByCol={props.bgEventSegsByCol}
                    businessHourSegsByCol={props.businessHourSegsByCol}
                    nowIndicatorSegsByCol={props.nowIndicatorSegsByCol}
                    dateSelectionSegsByCol={props.dateSelectionSegsByCol}
                    eventDragByCol={props.eventDragByCol}
                    eventResizeByCol={props.eventResizeByCol}
                    eventSelection={props.eventSelection}

                    // dimensions
                    {...computeColumns(area)}
                    slatHeight={area.y.edge(1)}
                  />
                </TimeGridSlots>
              ),
            },
          }}
        />
      </Grid.Group>
    </Grid>
  )
})

const ROWGROUP_ATTRS = { role: 'rowgroup' }
const ALL_DAY_ROWS = [{ key: 'all-day' }]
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
      role='rowheader'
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
  forPrint: boolean
  isStack: boolean
  children: any
}

/*
The days, and the slot lines across them
*/
function TimeGridSlots({ slatMetas, slatHeight, slatHeightRef, forPrint, isStack, children }: TimeGridSlotsProps) {
  useSlatHeightReport(slatHeightRef && slatHeight, slatHeightRef)

  return (
    <div
      className={forPrint ? classNames.rel : classNames.fill}
      style={{ height: (forPrint && !isStack) ? slatHeight * slatMetas.length : undefined }}
    >
      {/* fills the space under the slots too */}
      {children}
      <div aria-hidden className={joinClassNames(classNames.flexCol, forPrint ? classNames.fillX : classNames.rel)}>
        {!isStack && slatMetas.map((slatMeta, i) => (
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
