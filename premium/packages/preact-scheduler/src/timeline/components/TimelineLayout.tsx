import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  computeScale,
  computeViewBorderless,
  DateProfile,
  DayRange,
  generateClassName,
  getFooterScrollbarSticky,
  getIsHeightAuto,
  getTableHeaderSticky,
  Grid,
  Hit,
  PlainMs,
  setRef,
  SlicedProps,
  ViewContainer,
  ZonedMs,
  useHitTarget,
  useReportedSize,
  useViewContext,
  type GridHandle,
  type GridColumnGroup,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useMemo, useRef, type Ref, type ReactNode } from 'react'
import { isNowInTimelineRange, TimelineDateProfile } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'
import { useTimelineHeader } from '../useTimelineHeader'
import { computeTimelineHitData } from '../timeline-positioning'
import { buildSlotColumns } from '../slot-columns'
import { TimelineBg } from './TimelineBg'
import { TimelineFg } from './TimelineFg'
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
  onGrid: (grid: GridHandle | null) => void // for the view's scroll
}

/*
The Timeline layout, on FullGrid: one pane, whose columns are the slots. The header's cells span them,
and the body has one row, a lane for the events in front of the slots. In print, the events are in bands
that a page can break between, in front of slots that continue behind all pages
*/
export const TimelineLayout = memo(function TimelineLayout(props: TimelineLayoutProps) {
  const context = useViewContext()
  const { options } = context
  const bodyElRef = useRef<HTMLDivElement | null>(null)

  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const { tDateProfile, nowDate, todayRange, slicedProps, slotWidth, slotMinWidth, forPrint } = props
  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)

  const printCanvasWidth = forPrint ? props.printCanvasWidth : undefined

  const columnGroups = useMemo((): GridColumnGroup<any>[] => [{
    id: 'time',
    columns: buildSlotColumns(tDateProfile, slotMinWidth, printCanvasWidth),
    printStart: props.printScrollX,
  }], [tDateProfile, slotMinWidth, printCanvasWidth, props.printScrollX])

  const headerTiers = useTimelineHeader({
    dateProfile: props.dateProfile,
    tDateProfile,
    nowDate,
    nowMs: props.nowMs,
    todayRange,
    slotInnerWidthRef: forPrint ? undefined : props.slotInnerWidthRef,
  })

  // Hits
  // -----------------------------------------------------------------------------------------------

  useHitTarget(bodyElRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth, elHeight): Hit | null {
      if (props.slotWidth) {
        const scale = computeScale(bodyElRef.current, elWidth, elHeight)
        const hitData = computeTimelineHitData(
          positionLeft,
          elWidth,
          props.slotWidth * scale.x,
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

  const slats = () => (
    <TimelineSlats
      dateProfile={props.dateProfile}
      tDateProfile={tDateProfile}
      nowDate={nowDate}
      nowMs={props.nowMs}
      todayRange={todayRange}
      slotWidth={slotWidth}
    />
  )
  const bg = (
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
        columnGroups={columnGroups}
        direction={options.direction}
        height={verticalScrolling ? 'auto' : undefined}
        className={verticalScrolling ? classNames.liquid : ''}
        stickyScrollbar={getFooterScrollbarSticky(options)}
        onReady={props.onGrid}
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
                tiers: headerTiers,
                overlay: enableNowIndicator ? () => (
                  <TimelineNowIndicatorArrow
                    tDateProfile={tDateProfile}
                    nowMs={props.nowMs}
                    slotWidth={slotWidth}
                  />
                ) : undefined,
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
            expandRows
            views={{
              time: forPrint ? {
                background: () => <>{slats()}{bg}</>,
                rowLane: () => (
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
                canvasRef: bodyElRef,
                background: slats,
                overlay: enableNowIndicator ? () => (
                  <TimelineNowIndicatorLine
                    tDateProfile={tDateProfile}
                    nowMs={props.nowMs}
                    slotWidth={slotWidth}
                  />
                ) : undefined,
                rowLane: ({ reportHeight }) => (
                  <div
                    // hover resizers don't reach past the time. not while it scrolls, for sticky event titles
                    className={joinClassNames(classNames.rel, props.slotLiquid && classNames.crop)}
                  >
                    {bg}
                    <NaturalHeight heightRef={reportHeight}>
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
