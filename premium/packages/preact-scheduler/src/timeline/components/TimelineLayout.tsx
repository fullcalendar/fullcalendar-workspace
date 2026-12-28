import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  computeViewBorderless,
  DateProfile,
  DayRange,
  createGridScroller,
  generateClassName,
  getFooterScrollbarSticky,
  getIsHeightAuto,
  getTableHeaderSticky,
  Grid,
  Hit,
  PlainMs,
  RefMap,
  ScrollerInterface,
  setRef,
  SlicedProps,
  ViewContainer,
  ZonedMs,
  useHitTarget,
  useReportedSize,
  useViewContext,
  useAfterSize,
  type GridHandle,
  type GridPane,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useMemo, useRef, useState, type Ref, type ReactNode } from 'react'
import { isNowInTimelineRange, TimelineDateProfile } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'
import { computeTimelineHitData } from '../timeline-positioning'
import { TimelineBg } from './TimelineBg'
import { TimelineFg } from './TimelineFg'
import { TimelineHeaderRow } from './TimelineHeaderRow'
import { TimelineNowIndicatorArrow } from './TimelineNowIndicatorArrow'
import { TimelineNowIndicatorLine } from './TimelineNowIndicatorLine'
import { TimelinePrintFg } from './TimelinePrintFg'
import { TimelineSlats } from './TimelineSlats'
import { getTimelineSlotEl } from './timeline-slot-el'

export interface TimelineLayoutProps {
  className?: string
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  slicedProps: SlicedProps<TimelineRange>
  slotWidth: number | undefined
  forPrint: boolean
  printCanvasWidth: number | undefined // as wide as on screen, because the paper's width is unknown
  printScrollX: number // where the paper starts
  slotLiquid: boolean // all slots fit
  slotMinWidth: number | undefined // undefined until the labels are measured
  clientWidthRef: Ref<number>
  slotInnerWidthRef: Ref<number>
  timeScrollerRef: Ref<ScrollerInterface | null> // the time pane's, for the view's scroll
}

/*
The Timeline layout, on FullGrid: one pane, with a header row and one body row.
In print, the events are in bands that a page can break between, in front of slots that continue behind
all pages
*/
export const TimelineLayout = memo(function TimelineLayout(props: TimelineLayoutProps) {
  const context = useViewContext()
  const { options } = context
  const bodyElRef = useRef<HTMLDivElement | null>(null)

  // the innermost header row's slot label width
  const scheduleSlotInnerWidth = useAfterSize(() => {
    const headerSlotInnerWidth = headerRowInnerWidthMap.current.get(props.tDateProfile.cellRows.length - 1)

    if (headerSlotInnerWidth != null) {
      setRef(props.slotInnerWidthRef, headerSlotInnerWidth)
    }
  })
  const [headerRowInnerWidthMap] = useState(() => new RefMap<number, number>(scheduleSlotInnerWidth))

  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const { tDateProfile, nowDate, todayRange, slicedProps, slotWidth, slotMinWidth, forPrint } = props
  const { cellRows, slotCnt } = tDateProfile
  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)

  const printCanvasWidth = forPrint ? props.printCanvasWidth : undefined

  // one column, because the slots draw themselves
  const panes = useMemo((): GridPane<any>[] => [{
    id: 'time',
    columns: [{ id: 'slots', width: printCanvasWidth ?? { min: (slotMinWidth || 0) * slotCnt, grow: 1 } }],
    printStart: props.printScrollX,
  }], [slotMinWidth, slotCnt, printCanvasWidth, props.printScrollX])

  const [handleReady] = useState(() => {
    const scroller = createGridScroller({ pane: 'time' })

    return (grid: GridHandle | null) => {
      scroller.attach(grid)
      setRef(props.timeScrollerRef, grid && scroller)
    }
  })

  // Hits
  // -----------------------------------------------------------------------------------------------

  useHitTarget(bodyElRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth, elHeight): Hit | null {
      if (props.slotWidth) {
        const hitData = computeTimelineHitData(
          positionLeft,
          elWidth,
          props.slotWidth,
          isRtl,
          props.tDateProfile,
          context.dateEnv,
        )

        if (!hitData) {
          return null
        }

        return {
          dateProfile: props.dateProfile,
          dateSpan: hitData.dateSpan,
          rect: {
            ...hitData.rect,
            top: 0,
            bottom: elHeight,
          },
          getDayEl: () => getTimelineSlotEl(bodyElRef.current, hitData.slatIndex),
        }
      }

      return null
    },
  })

  const enableNowIndicator =
    !forPrint &&
    options.nowIndicator &&
    slotWidth != null &&
    isNowInTimelineRange(nowDate, props.dateProfile, tDateProfile)

  const slots = (
    <>
      <TimelineSlats
        dateProfile={props.dateProfile}
        tDateProfile={tDateProfile}
        nowDate={nowDate}
        nowMs={props.nowMs}
        todayRange={todayRange}
        slotWidth={slotWidth}
      />
      <TimelineBg
        tDateProfile={tDateProfile}
        nowMs={props.nowMs}
        todayRange={todayRange}
        bgEventSegs={slicedProps.bgEventSegs}
        businessHourSegs={slicedProps.businessHourSegs}
        dateSelectionSegs={forPrint ? null : slicedProps.dateSelectionSegs}
        eventResizeSegs={(!forPrint && slicedProps.eventResize) ? slicedProps.eventResize.segs : null}
        slotWidth={slotWidth}
      />
    </>
  )

  return (
    <ViewContainer
      viewSpec={context.viewSpec}
      className={joinClassNames(
        !forPrint && classNames.flexCol,
        props.className,
        generateClassName(options.tableClass, {
          borderlessX,
          borderlessTop,
          borderlessBottom,
          multiMonthColumns: 0,
        }),
        classNames.isolate,
      )}
    >
      <Grid
        bare
        print={forPrint}
        panes={panes}
        direction={options.direction}
        height={verticalScrolling ? 'auto' : undefined}
        className={verticalScrolling ? classNames.liquid : ''}
        stickyScrollbar={getFooterScrollbarSticky(options)}
        onReady={handleReady}
        onLayout={(layout) => {
          setRef(props.clientWidthRef, layout.panes.time.width)
        }}
      >
        <Grid.Group
          kind='head'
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
          <Grid.Head
            height='content'
            fillerClassName={() => joinClassNames(
              generateClassName(options.fillerClass, { inTableHeader: true }),
              classNames.borderlessY,
              classNames.borderlessEnd,
            )}
            dividerAfter={{
              className: generateClassName(options.slotHeaderDividerClass, {
                inTableHeader: true,
                options: { dayMinWidth: options.dayMinWidth },
              }),
            }}
            views={{
              time: {
                paneLane: () => (
                  <div className={classNames.rel}>
                    {cellRows.map((cells, rowIndex) => {
                      const rowLevel = cellRows.length - rowIndex - 1

                      return (
                        <TimelineHeaderRow
                          key={rowIndex}
                          dateProfile={props.dateProfile}
                          tDateProfile={tDateProfile}
                          nowDate={nowDate}
                          nowMs={props.nowMs}
                          todayRange={todayRange}
                          rowLevel={rowLevel}
                          cells={cells}
                          slotWidth={slotWidth}
                          innerWidthRef={forPrint ? undefined : headerRowInnerWidthMap.createRef(rowIndex)}
                        />
                      )
                    })}
                    {enableNowIndicator && (
                      <TimelineNowIndicatorArrow
                        tDateProfile={tDateProfile}
                        nowMs={props.nowMs}
                        slotWidth={slotWidth}
                      />
                    )}
                  </div>
                ),
              },
            }}
          />
        </Grid.Group>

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
            classNames.z0,
          )}
        >
          <Grid.Body
            id='body'
            rows={BODY_ROWS}
            rowKey='key'
            rowHeight={forPrint ? 'content' : 'auto'}
            height={verticalScrolling ? FILL : undefined}
            views={{
              time: forPrint ? {
                background: () => slots,
                paneLane: () => (
                  <div>
                    <div className={joinClassNames(options.timelineTopClass)} />
                    <TimelinePrintFg
                      dateProfile={props.dateProfile}
                      tDateProfile={tDateProfile}
                      nowMs={props.nowMs}
                      todayRange={todayRange}
                      fgEventSegs={slicedProps.fgEventSegs}
                      eventSelection={slicedProps.eventSelection}
                      slotWidth={slotWidth}
                    />
                    <div className={joinClassNames(options.timelineBottomClass)} />
                  </div>
                ),
              } : {
                paneLane: ({ reporter }) => (
                  <div
                    // hover resizers don't reach past the time. not while it scrolls, for sticky event titles
                    className={joinClassNames(classNames.fill, props.slotLiquid && classNames.crop)}
                    ref={bodyElRef}
                  >
                    {slots}
                    <NaturalHeight heightRef={reporter(0).reportHeight}>
                      <div className={joinClassNames(options.timelineTopClass)} />
                      <TimelineFg
                        dateProfile={props.dateProfile}
                        tDateProfile={tDateProfile}
                        nowMs={props.nowMs}
                        todayRange={todayRange}
                        fgEventSegs={slicedProps.fgEventSegs}
                        eventDrag={slicedProps.eventDrag}
                        eventResize={slicedProps.eventResize}
                        eventSelection={slicedProps.eventSelection}
                        label={options.eventsHint}
                        slotWidth={slotWidth}
                      />
                      <div className={joinClassNames(options.timelineBottomClass)} />
                    </NaturalHeight>
                    {enableNowIndicator && (
                      <TimelineNowIndicatorLine
                        tDateProfile={tDateProfile}
                        nowMs={props.nowMs}
                        slotWidth={slotWidth}
                      />
                    )}
                  </div>
                ),
              },
            }}
          />
        </Grid.Group>
      </Grid>
    </ViewContainer>
  )
})

const BODY_ROWS = [{ key: 'events' }]
const FILL = { grow: 1 }

/*
In-flow content, at its own height. The slats and background fill whatever is around it
*/
function NaturalHeight(props: { heightRef: (height: number | null) => void, children: ReactNode }) {
  const heightRef = useMemo(() => (height: number | null) => {
    props.heightRef(height == null ? null : Math.max(height, 1)) // a row can't be empty
  }, [props.heightRef])
  const ref = useReportedSize({ watchHeight: true, heightRef })

  return (
    <div ref={ref} className={classNames.flexCol}>
      {props.children}
    </div>
  )
}
