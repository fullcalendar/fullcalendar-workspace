import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { ZonedMs } from '../../datelib/time-zone'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { RefMap } from '../../util/RefMap'
import { Ruler } from '../../fullgrid/Ruler'
import { Scroller } from '../../fullgrid/Scroller'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { ScrollerInterface, ScrollerSyncerInterface } from '../../fullgrid/scroller-types'
import { SlicedCoordRange } from '../../event-segs/coord-range'
import { useAfterSize } from '../../layout/useAfterSize'
import { getHorizontalGrid, getIsHeightAuto, getFooterScrollbarSticky, getTableHeaderSticky } from '../../scrollgrid/layout-options'
import { isArraysEqual } from '../../util/array'
import { generateClassName } from '../../render-hook/render-hook-types'
import { memo, useRef, useState, type Ref } from 'react'
import { useViewContext } from '../../context/useViewContext'
import { useInitialScroll } from '../../scrollgrid/useInitialScroll'
import { useScrollerSyncer } from '../../scrollgrid/useScrollerSyncer'
import { useMeasuredState } from '../../layout/useMeasuredState'
import classNames from '../../styles.module.css'
import { DayGridHeaderRow } from '../../daygrid/components/DayGridHeaderRow'
import { RowConfig } from '../../day-table/header-tier'
import { computeDayGridColumns } from '../../day-table/column-sizing'
import { TimeSlatAxis } from "../time-slat-meta"
import { TimeGridRange } from '../../day-table/time-grid-range'
import { TimeGridAllDayHeader } from "./TimeGridAllDayHeader"
import { TimeGridAllDayLane } from "./TimeGridAllDayLane"
import { TimeGridCols } from "./TimeGridCols"
import { TimeGridNowIndicator } from "./TimeGridNowIndicator"
import { TimeGridSlatHeader } from "./TimeGridSlatHeader"
import { TimeGridSlatLane } from "./TimeGridSlatLane"
import { computeSlatHeight, computeNowIndicatorDayDate } from './time-geometry'
import { TimeGridWeekNumber } from "./TimeGridWeekNumber"
import { computeViewBorderless } from '../../views/view-borderless'
import { TimeGridAxisEmpty } from "./TimeGridAxisEmpty"
import { TimeGridPrint } from './TimeGridPrint'
import { useSlatHeightReport, useTimeGridAxis } from './useTimeGridAxis'

export interface TimeGridLayoutPannableProps {
  dateProfile: DateProfile
  nowDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  cells: DayTableCell[]
  axis: TimeSlatAxis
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
  timeScrollerRef?: Ref<ScrollerInterface>
  slatHeightRef?: Ref<number>

  // dimensions
  dayMinWidth: number
}

/*
The TimeGrid layout with dayMinWidth: the days scroll horizontally, in header, all-day and body
scrollers kept in sync, and the axis scrolls vertically with the body
*/
export const TimeGridLayoutPannable = memo(function TimeGridLayoutPannable(props: TimeGridLayoutPannableProps) {
  const { options, pluginHooks } = useViewContext()
  const Grid = getHorizontalGrid(pluginHooks)
  const { axisWidth, slatInnerHeight, labelWidths, slatHeights } = useTimeGridAxis(props.forPrint)
  const [totalWidth, setTotalWidth] = useMeasuredState()
  const [bodyHeight, setBodyHeight] = useMeasuredState()
  const [clientWidth, setClientWidth] = useMeasuredState()
  const [clientHeight, setClientHeight] = useMeasuredState()
  const [stickyBottomScrollbarWidth, setStickyBottomScrollbarWidth] = useMeasuredState()
  const [headerTierHeights, setHeaderTierHeights] = useState<number[]>(EMPTY_HEIGHTS)

  // header tier heights: the taller of each tier's label and main row
  const headerTierHeightsRef = useRef(headerTierHeights) // what was last set
  const scheduleHeaderHeights = useAfterSize(() => {
    const headerLabelInnerHeightMap = headerLabelInnerHeightRefMap.current
    const headerMainInnerHeightMap = headerMainInnerHeightRefMap.current
    const heights = []

    // important to loop using 'main' because 'label' might not be tracking height if empty
    for (const [tierNum, mainHeight] of headerMainInnerHeightMap.entries()) {
      heights[tierNum] = Math.max(headerLabelInnerHeightMap.get(tierNum) || 0, mainHeight)
    }

    if (!isArraysEqual(headerTierHeightsRef.current, heights)) {
      setHeaderTierHeights(headerTierHeightsRef.current = heights)
    }
  })
  const [headerLabelInnerHeightRefMap] = useState(() => new RefMap<number, number>(scheduleHeaderHeights)) // keyed by tierNum
  const [headerMainInnerHeightRefMap] = useState(() => new RefMap<number, number>(scheduleHeaderHeights)) // keyed by tierNum

  // scrollers
  // The print table replaces the body while the date headers stay
  // mounted. Restore the horizontal position independently of scrollTime.
  const dayScrollerRef = useRef<ScrollerSyncerInterface | null>(null)
  const dayScroll = useInitialScroll({
    scrollerRef: dayScrollerRef,
    isEnabled: !props.forPrint,
    createInitial: () => 0,
    resetKey: props.dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project: x => ({ x }),
    isUserScroll: isDevice => isDevice,
    readPosition: scroller => ({ x: scroller.x }),
  })
  // Print may begin before scrollEnd or after focus moved the viewport
  // without a wheel gesture. Keep the current synced coordinate.
  useIsomorphicLayoutEffect(() => {
    const syncer = dayScrollerRef.current
    if (syncer) {
      const remember = (_isDevice: boolean, x: number) => dayScroll.setPosition({ x })
      syncer.addScrollListener(remember)
      return () => syncer.removeScrollListener(remember)
    }
  }, [props.forPrint, dayScroll])

  const headerScrollerRef = useRef<Scroller>(null)
  const allDayScrollerRef = useRef<Scroller>(null)
  const mainScrollerRef = useRef<Scroller>(null)
  const axisScrollerRef = useRef<Scroller>(null)
  useScrollerSyncer(
    /* isHorizontal = */ false,
    // main first: once a scroll ends, the syncer's y reads its first scroller, and only main is sure
    // to be scrollable (the shell checks whether a restored position was reached)
    [mainScrollerRef, axisScrollerRef],
    props.timeScrollerRef,
  )

  const { nowDate, headerTiers, forPrint } = props
  const nowIndicatorDayDate = (!forPrint && options.nowIndicator)
    ? computeNowIndicatorDayDate(nowDate, props.nowIndicatorSegsByCol, props.cells)
    : undefined
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)

  const endScrollbarWidth = (!forPrint && totalWidth != null && clientWidth != null && axisWidth != null)
    ? totalWidth - clientWidth - (axisWidth + 1) // +1 for hardcoded divider!
    : undefined

  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)
  const footerScrollbarSticky = !forPrint && getFooterScrollbarSticky(options)

  const { canvasWidth, appliedColWidth, cellIsNarrow, cellIsMicro } = computeDayGridColumns(
    props.cells.length,
    clientWidth,
    forPrint ? undefined : props.dayMinWidth,
    options,
  )

  const slatCnt = props.axis.slats.length
  const [slatHeight, slatLiquidHeight] = computeSlatHeight( // TODO: memo?
    !getIsHeightAuto(options) && options.expandRows,
    slatCnt,
    options.slotMinHeight,
    slatInnerHeight,
    clientHeight,
  )
  useSlatHeightReport(slatHeight, props.slatHeightRef)

  // TODO: have computeSlatHeight return?
  const totalSlatHeight = (slatHeight || 0) * slatCnt

  const rowsNotExpanding = verticalScrolling && !options.expandRows &&
    clientHeight != null && clientHeight > totalSlatHeight

  const firstBodyRowIndex = options.dayHeaders ? headerTiers.length + 1 : 1

  const bottomScrollbarWidth =
    footerScrollbarSticky
      ? stickyBottomScrollbarWidth
      : (bodyHeight != null && clientHeight != null)
        ? (bodyHeight - clientHeight)
        : undefined

  return (
    <>
      {options.dayHeaders && (
        <div
          className={joinClassNames(
            generateClassName(options.tableHeaderClass, {
              isSticky: tableHeaderSticky,
              borderlessX,
              borderlessTop,
              borderlessBottom,
              multiMonthColumns: 0,
            }),
            // See the note in TimeGridLayout about why print doesn't use repeating headers.
            classNames.flexCol,
            tableHeaderSticky && classNames.tableHeaderSticky,
            classNames.z1,
          )}
        >
          <div className={classNames.flexRow}>
            {/* HEADER / labels
            -------------------------------------------------------------------------------------*/}
            <div
              role='rowgroup'
              className={classNames.contentBox}
              style={{ width: axisWidth }}
            >
              {headerTiers.map((rowConfig, tierNum) => (
                <div
                  key={tierNum}
                  role='row'
                  aria-rowindex={tierNum + 1}
                  className={joinClassNames(
                    options.dayHeaderRowClass,
                    classNames.flexRow,
                    classNames.contentBox,
                    classNames.borderlessX,
                    classNames.borderlessTop,
                    tierNum === props.headerTiers.length - 1 && classNames.borderlessBottom,
                  )}
                  style={{
                    height: headerTierHeights[tierNum],
                  }}
                >
                  {(options.weekNumbers && rowConfig.isDateRow) ? (
                    <TimeGridWeekNumber
                      dateProfile={props.dateProfile}
                      innerWidthRef={labelWidths.createRef(tierNum)}
                      innerHeightRef={headerLabelInnerHeightRefMap.createRef(tierNum)}
                      width={undefined}
                      isLiquid={true}
                      isNarrow={cellIsNarrow}
                    />
                  ) : (
                    <TimeGridAxisEmpty
                      width={undefined}
                      isLiquid={true}
                    />
                  )}
                </div>
              ))}
            </div>
            <div
              className={generateClassName(options.slotHeaderDividerClass, {
                inTableHeader: true,
                options: { dayMinWidth: options.dayMinWidth },
              })}
            />
            {/* HEADER / main (horizontal scroller)
            -------------------------------------------------------------------------------------*/}
            <Scroller passive
              horizontal={!forPrint}
              hideScrollbars
              className={joinClassNames(classNames.flexRow, classNames.liquid)}
              ref={headerScrollerRef}
            >
              {/* TODO: converge with DayGridHeader */}
              <div
                role='rowgroup'
                className={canvasWidth == null ? classNames.liquid : ''}
                style={{ width: canvasWidth }}
              >
                {props.headerTiers.map((rowConfig, tierNum) => (
                  <DayGridHeaderRow
                    {...rowConfig}
                    key={tierNum}
                    role='row'
                    rowIndex={tierNum}
                    borderBottom={tierNum < props.headerTiers.length - 1}
                    height={headerTierHeights[tierNum]}
                    colWidth={appliedColWidth}
                    viewportWidth={clientWidth}
                    innerHeightRef={headerMainInnerHeightRefMap.createRef(tierNum)}
                    cellIsNarrow={cellIsNarrow}
                    cellIsMicro={cellIsMicro}
                    rowLevel={props.headerTiers.length - tierNum - 1}
                  />
                ))}
              </div>
              {Boolean(endScrollbarWidth) && (
                <div
                  className={joinClassNames(
                    generateClassName(options.fillerClass, { inTableHeader: true }),
                    classNames.borderlessY,
                    classNames.borderlessEnd,
                  )}
                  style={{ minWidth: endScrollbarWidth }}
                />
              )}
            </Scroller>
          </div>
          <div
            className={generateClassName(options.dayHeaderDividerClass, {
              isSticky: tableHeaderSticky,
              multiMonthColumns: 0,
              options: { allDaySlot: Boolean(options.allDaySlot) },
            })}
          />
        </div>
      )}
      <div // the "body"
        role='rowgroup'
        className={joinClassNames(
          generateClassName(options.tableBodyClass, {
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns: 0,
          }),
          classNames.flexCol,
          verticalScrolling && classNames.liquid,
          classNames.isolate,
          classNames.z0,
        )}
      >
        {options.allDaySlot && (
          <>
            <div
              role='row'
              aria-rowindex={firstBodyRowIndex}
              className={joinClassNames(classNames.flexRow, classNames.z1)}
            >
              {/* ALL-DAY / label
              -----------------------------------------------------------------------------------*/}
              <TimeGridAllDayHeader
                width={axisWidth}
                innerWidthRef={labelWidths.createRef('allDay')}
                isNarrow={cellIsNarrow}
              />
              <div
                className={generateClassName(options.slotHeaderDividerClass, {
                  inTableHeader: false,
                  options: { dayMinWidth: options.dayMinWidth },
                })}
              />
              {/* ALL-DAY / main (horizontal scroller)
              -----------------------------------------------------------------------------------*/}
              <Scroller
                horizontal={!forPrint}
                hideScrollbars
                // fill remaining width
                className={joinClassNames(classNames.flexRow, classNames.liquidX)}
                ref={allDayScrollerRef}
              >
                <div
                  className={joinClassNames(classNames.flexRow, forPrint && classNames.liquid)}
                  style={{ width: canvasWidth }}
                >
                  <TimeGridAllDayLane
                    dateProfile={props.dateProfile}
                    todayRange={props.todayRange}
                    cells={props.cells}
                    showDayNumbers={false}
                    forPrint={forPrint}
                    className={joinClassNames(classNames.borderless, classNames.liquidX)}
                    cellIsNarrow={cellIsNarrow}
                    cellIsMicro={cellIsMicro}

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
                    colWidth={appliedColWidth}
                  />
                </div>
                {Boolean(endScrollbarWidth) && (
                  <div
                    className={joinClassNames(
                      generateClassName(options.fillerClass, { inTableHeader: false }),
                      classNames.borderlessY,
                      classNames.borderlessEnd,
                    )}
                    style={{ minWidth: endScrollbarWidth }}
                  />
                )}
              </Scroller>
            </div>
            {/* TODO: don't show div if no classname */}
            <div
              className={joinClassNames(options.allDayDividerClass, classNames.z2)}
            />
          </>
        )}
        {forPrint ? (
          <TimeGridPrint
            {...props}
            axisWidth={axisWidth}
            slatHeight={slatHeight}
            cellIsNarrow={cellIsNarrow}
            cellIsMicro={cellIsMicro}
          />
        ) : (
          <div
            role="row"
            aria-rowindex={firstBodyRowIndex + (options.allDaySlot ? 1 : 0)}
            className={joinClassNames(
              classNames.flexRow,
              classNames.rel, // for Ruler.fillStart
              verticalScrolling && classNames.liquid,
              classNames.z0,
            )}
          >
            {/* SLATS / labels (vertical scroller)
            ---------------------------------------------------------------------------------------*/}
            <Scroller passive
              vertical={verticalScrolling}
              hideScrollbars
              className={joinClassNames(classNames.flexCol, classNames.contentBox)}
              style={{
                width: axisWidth,
              }}
              ref={axisScrollerRef}
              clientHeightRef={setBodyHeight}
            >
              <div // canvas
                role="rowheader"
                className={joinClassNames(
                  classNames.flexCol,
                  classNames.grow,
                  classNames.rel, // for TimeGridNowIndicator
                )}
              >
                <div className={classNames.srOnly}>{options.timedText}</div>
                <div // label list
                  aria-hidden
                  className={joinClassNames(
                    classNames.flexCol,
                    (verticalScrolling && options.expandRows) && classNames.grow,
                  )}
                >
                  {props.axis.slats.map((slatMeta, slatI) => (
                    <TimeGridSlatHeader
                      {...slatMeta /* FYI doesn't need isoTimeStr */}
                      key={slatMeta.key}
                      innerWidthRef={labelWidths.createRef(slatMeta.key)}
                      innerHeightRef={slatHeights.createRef(slatMeta.key)}
                      borderTop={Boolean(slatI)}
                      isNarrow={cellIsNarrow}
                      height={slatLiquidHeight ? undefined : slatHeight}
                      liquidHeight={slatLiquidHeight}
                    />
                  ))}
                </div>
                {nowIndicatorDayDate != null && (
                  <TimeGridNowIndicator
                    header
                    nowDate={nowDate}
                    dayDate={nowIndicatorDayDate}
                    axis={props.axis}
                    totalHeight={slatHeight != null ? slatHeight * slatCnt : undefined}
                  />
                )}
                {Boolean(rowsNotExpanding || bottomScrollbarWidth) && (
                  <div
                    className={joinClassNames(
                      generateClassName(options.fillerClass, { inTableHeader: false }),
                      classNames.borderlessX,
                      classNames.borderlessBottom,
                      rowsNotExpanding && classNames.liquid,
                    )}
                    style={{
                      minHeight: bottomScrollbarWidth,
                    }}
                  />
                )}
              </div>
            </Scroller>
            <div
              className={generateClassName(options.slotHeaderDividerClass, {
                inTableHeader: false,
                options: { dayMinWidth: options.dayMinWidth },
              })}
            />
            {/* SLATS / main (scroller)
            ---------------------------------------------------------------------------------------*/}
            <div
              // we need this div because it's bad for Scroller to have left/right borders,
              // AND because we need to containt the FooterScrollbar
              className={joinClassNames(classNames.flexCol, classNames.liquid)}
            >
              <Grid
                bounded={verticalScrolling}
                horizontalPeers={[headerScrollerRef, allDayScrollerRef]}
                horizontalRef={dayScrollerRef}
                stickyFooter={footerScrollbarSticky}
                canvasWidth={canvasWidth}
                railHeightRef={setStickyBottomScrollbarWidth}
                bodyRef={mainScrollerRef}
                bodyClass={classNames.rel}
                clientWidthRef={setClientWidth}
                clientHeightRef={setClientHeight}
              >
                <div // canvas (grows b/c of filler at bottom)
                  className={joinClassNames(classNames.flexCol, classNames.grow, classNames.rel)}
                  style={{
                    width: canvasWidth,
                  }}
                >
                  <TimeGridCols
                    dateProfile={props.dateProfile}
                    nowMs={props.nowMs}
                    todayRange={props.todayRange}
                    cells={props.cells}
                    axis={props.axis}
                    isStack={false}
                    className={classNames.fill}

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
                    colWidth={appliedColWidth}
                    slatHeight={slatHeight}
                    cellIsNarrow={cellIsNarrow}
                    cellIsMicro={cellIsMicro}
                  />

                  <div // slot list
                    aria-hidden
                    className={joinClassNames(
                      classNames.flexCol,
                      (verticalScrolling && options.expandRows) && classNames.grow,
                      classNames.rel,
                    )}
                  >
                    {props.axis.slats.map((slatMeta, slatI) => (
                      <div
                        key={slatMeta.key}
                        className={joinClassNames(
                          classNames.flexRow,
                          slatLiquidHeight && classNames.liquid,
                        )}
                        style={{
                          height: slatLiquidHeight ? '' : slatHeight,
                        }}
                      >
                        <TimeGridSlatLane
                          {...slatMeta /* FYI doesn't need isoTimeStr */}
                          key={slatMeta.key}
                          borderTop={Boolean(slatI)}
                        />
                      </div>
                    ))}
                  </div>
                  {rowsNotExpanding && (
                    <div
                      className={joinClassNames(
                        generateClassName(options.fillerClass, { inTableHeader: false }),
                        classNames.borderlessX,
                        classNames.borderlessBottom,
                        classNames.liquid,
                      )}
                    />
                  )}
                </div>
              </Grid>
            </div>
          </div>
        )}
      </div>{/* END rowgroup */}
      <Ruler widthRef={setTotalWidth} />
    </>
  )
})

const EMPTY_HEIGHTS: number[] = []
