import { joinClassNames } from '../../util/html'
import { PlainMs } from '../../datelib/marker'
import { ZonedMs } from '../../datelib/time-zone'
import { DayRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayTableCell } from '../../day-table/day-grid-range'
import { EventRangeProps } from '../../event-segs/event-ranges'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { generateClassName } from '../../render-hook/render-hook-types'
import { getIsHeightAuto, getTableHeaderSticky } from '../../scrollgrid/layout-options'
import { Ruler } from '../../fullgrid/Ruler'
import { VerticalGrid } from '../../fullgrid/VerticalGrid'
import { ScrollerInterface } from '../../fullgrid/scroller-types'
import { SlicedCoordRange } from '../../event-segs/coord-range'
import { memo, useRef, useState, type Ref } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useViewOptions } from '../../context/useGranularContexts'
import { useMeasuredState } from '../../layout/useMeasuredState'
import classNames from '../../styles.module.css'
import { DayGridHeaderRow } from '../../daygrid/components/DayGridHeaderRow'
import { computeDayGridColumns } from '../../day-table/column-sizing'
import { RowConfig } from '../../day-table/header-tier'
import { TimeSlatAxis } from "../time-slat-meta"
import { TimeGridRange } from '../../day-table/time-grid-range'
import { TimeGridAllDayHeader } from "./TimeGridAllDayHeader"
import { TimeGridAllDayLane } from "./TimeGridAllDayLane"
import { TimeGridAxisEmpty } from "./TimeGridAxisEmpty"
import { TimeGridCols } from "./TimeGridCols"
import { TimeGridNowIndicator } from "./TimeGridNowIndicator"
import { TimeGridSlatHeader } from "./TimeGridSlatHeader"
import { TimeGridSlatLane } from "./TimeGridSlatLane"
import { TimeGridWeekNumber } from "./TimeGridWeekNumber"
import { computeSlatHeight, computeNowIndicatorDayDate } from './time-geometry'
import { TimeGridPrint } from './TimeGridPrint'
import { computeViewBorderless } from '../../views/view-borderless'
import { useSlatHeightReport, useTimeGridAxis } from './useTimeGridAxis'
import { settleRequestAnimationFrame } from '../../util/settle'

export interface TimeGridLayoutNormalProps {
  dateProfile: DateProfile
  nowDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  cells: DayTableCell[]
  axis: TimeSlatAxis,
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
}

/*
The TimeGrid layout without dayMinWidth: one vertical scroller, with the axis inside it
*/
export const TimeGridLayoutNormal = memo(function TimeGridLayoutNormal(props: TimeGridLayoutNormalProps) {
  const options = useViewOptions()
  const { axisWidth, slatInnerHeight, labelWidths, slatHeights } = useTimeGridAxis(props.forPrint)
  const [totalWidth, setTotalWidth] = useState<number | undefined>(undefined)
  const [clientWidth, setClientWidth] = useMeasuredState()
  const [clientHeight, setClientHeight] = useMeasuredState()
  const isActiveRef = useRef(false)
  const [handleTotalWidth] = useState(() => (totalWidth: number | null) => {
    if (totalWidth == null) { // unmounting. see useMeasuredState
      return
    }

    // Must delay the rerender because might change the width of the all-day DayGridRow events,
    // which shows a ResizeObserver loop warning
    settleRequestAnimationFrame(() => {
      if (isActiveRef.current) {
        setTotalWidth(totalWidth)
      }
    })
  })

  useIsomorphicLayoutEffect(() => {
    isActiveRef.current = true

    return () => {
      isActiveRef.current = false
    }
  }, [])

  const { nowDate, forPrint } = props
  const nowIndicatorDayDate = (!forPrint && options.nowIndicator)
    ? computeNowIndicatorDayDate(nowDate, props.nowIndicatorSegsByCol, props.cells)
    : undefined
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)

  const endScrollbarWidth = (totalWidth != null && clientWidth != null && !forPrint)
    ? totalWidth - clientWidth
    : undefined

  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)

  const slatCnt = props.axis.slats.length
  const [slatHeight, slatLiquidHeight] = computeSlatHeight(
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

  const { cellIsNarrow, cellIsMicro } = computeDayGridColumns(props.cells.length, clientWidth, undefined, options)

  return (
    <>
      {/* HEADER
      ---------------------------------------------------------------------------------------*/}
      {options.dayHeaders && (
        <div
          role='rowgroup'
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
          {props.headerTiers.map((rowConfig, tierNum) => (
            <div
              key={tierNum}
              role='row'
              className={classNames.flexRow}
            >
              <div
                className={joinClassNames(
                  options.dayHeaderRowClass,
                  classNames.flexRow,
                  classNames.borderlessX,
                  classNames.borderlessTop,
                  tierNum === props.headerTiers.length - 1 && classNames.borderlessBottom,
                )}
              >
                {(options.weekNumbers && rowConfig.isDateRow) ? (
                  <TimeGridWeekNumber
                    dateProfile={props.dateProfile}
                    innerWidthRef={labelWidths.createRef(tierNum)}
                    width={axisWidth}
                    isLiquid={false}
                    isNarrow={cellIsNarrow}
                  />
                ) : (
                  <TimeGridAxisEmpty
                    width={axisWidth}
                    isLiquid={false}
                  />
                )}
              </div>
              <div
                className={generateClassName(options.slotHeaderDividerClass, {
                  inTableHeader: true,
                  options: { dayMinWidth: options.dayMinWidth },
                })}
              />
              <DayGridHeaderRow
                {...rowConfig}
                className={classNames.liquid}
                borderBottom={tierNum < props.headerTiers.length - 1}
                viewportWidth={clientWidth}
                cellIsNarrow={cellIsNarrow}
                cellIsMicro={cellIsMicro}
                rowLevel={props.headerTiers.length - tierNum - 1}
              />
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
            </div>
          ))}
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
        {/* ALL-DAY
        ---------------------------------------------------------------------------------------*/}
        {options.allDaySlot && (
          <>
            <div
              role='row'
              className={joinClassNames(classNames.flexRow, classNames.z1)}
            >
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
              <TimeGridAllDayLane
                dateProfile={props.dateProfile}
                todayRange={props.todayRange}
                cells={props.cells}
                showDayNumbers={false}
                forPrint={forPrint}
                className={joinClassNames(classNames.liquidX, classNames.borderless)}
                cellIsNarrow={cellIsNarrow}
                cellIsMicro={cellIsMicro}
                // content
                fgEventSegs={props.fgEventSegs}
                bgEventSegs={props.bgEventSegs}
                businessHourSegs={props.businessHourSegs}
                dateSelectionSegs={props.dateSelectionSegs}
                eventDrag={props.eventDrag}
                eventResize={props.eventResize}
                eventSelection={props.eventSelection}
                dayMaxEvents={props.dayMaxEvents}
                dayMaxEventRows={props.dayMaxEventRows}
              />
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
            </div>
            {/* TODO: don't show div if no classname */}
            <div
              className={joinClassNames(options.allDayDividerClass, classNames.z2)}
            />
          </>
        )}
        {/* SLATS
        -----------------------------------------------------------------------------------------*/}
        {forPrint ? (
          <TimeGridPrint
            {...props}
            axisWidth={axisWidth}
            slatHeight={slatHeight}
            cellIsNarrow={cellIsNarrow}
            cellIsMicro={cellIsMicro}
          />
        ) : (
          <VerticalGrid
            bounded={verticalScrolling}
            bodyClass={joinClassNames(classNames.rel, classNames.z0)}
            bodyRef={props.timeScrollerRef as any}
            clientWidthRef={setClientWidth}
            clientHeightRef={setClientHeight}
          >
            <div // canvas (grows b/c of filler at bottom)
              className={joinClassNames(
                classNames.flexCol,
                classNames.grow,
                classNames.rel,
              )}
            >
              <div
                role="row"
                className={joinClassNames(
                  classNames.flexRow,
                  classNames.fill,
                )}
              >
                <div
                  role="rowheader"
                  className={classNames.contentBox}
                  style={{ width: axisWidth }}
                >
                  <div className={classNames.srOnly}>{options.timedText}</div>
                </div>
                <div
                  className={generateClassName(options.slotHeaderDividerClass, {
                    inTableHeader: false,
                    options: { dayMinWidth: options.dayMinWidth },
                  })}
                />
                <TimeGridCols
                  dateProfile={props.dateProfile}
                  nowMs={props.nowMs}
                  todayRange={props.todayRange}
                  cells={props.cells}
                  axis={props.axis}
                  isStack={false}
                  className={classNames.liquid}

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
                  slatHeight={slatHeight}
                  cellIsNarrow={cellIsNarrow}
                  cellIsMicro={cellIsMicro}
                />
              </div>

              <div
                aria-hidden
                className={joinClassNames(
                  classNames.flexCol,
                  (verticalScrolling && options.expandRows) && classNames.grow,
                  classNames.rel, // needs abs/rel for zIndex
                )}
              >
                {props.axis.slats.map((slatMeta, slatI) => (
                  <div
                    key={slatMeta.key}
                    className={joinClassNames(
                      slatLiquidHeight && classNames.liquid,
                      classNames.flexRow,
                    )}
                    style={{
                      height: slatLiquidHeight ? undefined : slatHeight,
                    }}
                  >
                    <div
                      // the pannable version of TimeGrid has axis labels all consecutive in one column
                      // simulate this for the non-pannable version
                      className={classNames.flexCol}
                      style={{ width: axisWidth }}
                    >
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
                    </div>
                    <div
                      className={generateClassName(options.slotHeaderDividerClass, {
                        inTableHeader: false,
                        options: { dayMinWidth: options.dayMinWidth },
                      })}
                      style={{ visibility: 'hidden' }}
                      // ^TODO: className?
                      // invisible because dayLanes show the line
                    />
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

              {nowIndicatorDayDate != null && (
                <TimeGridNowIndicator
                  header
                  nowDate={nowDate}
                  dayDate={nowIndicatorDayDate}
                  axis={props.axis}
                  totalHeight={slatHeight != null ? slatHeight * slatCnt : undefined}
                />
              )}
            </div>
          </VerticalGrid>
        )}
      </div>
      <Ruler widthRef={handleTotalWidth} />
    </>
  )
})
