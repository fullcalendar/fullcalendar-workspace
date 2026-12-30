import { Grid } from '@fullcalendar/preact/fullgrid/two-axis'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  computeViewBorderless,
  generateClassName,
  getFooterScrollbarSticky,
  getIsHeightAuto,
  getTableHeaderSticky,
  Hit,
  Ruler,
  ScrollerInterface,
  ViewContainer,
  useHitTarget,
  useMeasuredState,
  useAfterSize,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineLayoutProps } from './timeline-layout-props'
import { memo, useRef, useState, type Ref } from 'react'
import { isNowInTimelineRange } from '../timeline-date-profile'
import { computeTimelineHitData } from '../timeline-positioning'
import { TimelineBg } from './TimelineBg'
import { TimelineFg, createTimelinePlacement } from './TimelineFg'
import { TimelineHeaderRow } from './TimelineHeaderRow'
import { TimelineNowIndicator } from './TimelineNowIndicator'
import { TimelineSlats } from './TimelineSlats'
import { getTimelineSlotEl } from './timeline-slot-el'

export interface TimelineLayoutNormalProps extends TimelineLayoutProps {
  clientWidth: number | undefined
  clientWidthRef: Ref<number>
  slotInnerWidthRef: Ref<number>
  timeScrollerRef: Ref<ScrollerInterface | null> // the time syncer, for the view's scroll
}

export const TimelineLayoutNormal = memo(function TimelineLayoutNormal(props: TimelineLayoutNormalProps) {
  const context = useViewContext()
  const { options } = context
  const [totalWidth, setTotalWidth] = useMeasuredState()

  // refs
  const bodyElRef = useRef<HTMLDivElement | null>(null)

  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const { tDateProfile, nowDate, todayRange, slicedProps, slotWidth, canvasWidth } = props
  const [, setRevision] = useState(0)
  const invalidate = useAfterSize(() => setRevision(value => value + 1))
  const [lane] = useState(() => createTimelinePlacement(invalidate))
  const { cellRows } = tDateProfile
  const verticalScrolling = !getIsHeightAuto(options)
  const tableHeaderSticky = getTableHeaderSticky(options)
  const footerScrollbarSticky = getFooterScrollbarSticky(options)
  const endScrollbarWidth = (totalWidth != null && props.clientWidth != null)
    ? totalWidth - props.clientWidth
    : undefined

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
          context.dateProfileGenerator,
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
    options.nowIndicator &&
    slotWidth != null &&
    isNowInTimelineRange(nowDate, tDateProfile)

  return (
    <ViewContainer
      className={joinClassNames(
        classNames.flexCol,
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
        canvasWidth={canvasWidth}
        horizontalRef={props.timeScrollerRef}
        bounded={verticalScrolling}
        stickyHeader={tableHeaderSticky}
        stickyFooter={footerScrollbarSticky}
        clientWidthRef={props.clientWidthRef}
        endGutter={endScrollbarWidth}
        headerClass={joinClassNames(
          generateClassName(options.tableHeaderClass, {
            isSticky: tableHeaderSticky,
            borderlessX, borderlessTop, borderlessBottom, multiMonthColumns: 0,
          }),
          classNames.z1,
        )}
        header={(
          <div
            className={joinClassNames(
              classNames.rel,
              canvasWidth == null && classNames.liquid,
            )}
            style={{ width: canvasWidth }}
          >
            {cellRows.map((cells, rowIndex) => {
              const rowLevel = cellRows.length - rowIndex - 1

              return (
                <TimelineHeaderRow
                  key={rowLevel}
                  dateProfile={props.dateProfile}
                  tDateProfile={tDateProfile}
                  nowDate={nowDate}
                  nowMs={props.nowMs}
                  todayRange={todayRange}
                  rowLevel={rowLevel}
                  cells={cells}
                  slotWidth={slotWidth}
                  innerWidthRef={rowLevel === 0 ? props.slotInnerWidthRef : undefined}
                />
              )
            })}
            {enableNowIndicator && (
              <TimelineNowIndicator
                header
                tDateProfile={tDateProfile}
                nowMs={props.nowMs}
                slotWidth={slotWidth}
              />
            )}
          </div>
        )}
        fillerClass={Boolean(endScrollbarWidth) && generateClassName(options.fillerClass, { inTableHeader: true })}
        dividerClass={generateClassName(options.slotHeaderDividerClass, {
          inTableHeader: true,
          options: { dayMinWidth: options.dayMinWidth },
        })}
        bodyClass={joinClassNames(
          generateClassName(options.tableBodyClass, {
            borderlessX, borderlessTop, borderlessBottom, multiMonthColumns: 0,
          }),
          classNames.z0,
        )}
      >
        <div
          className={joinClassNames(classNames.rel, classNames.grow)}
          style={{ width: canvasWidth }}
          ref={bodyElRef}
        >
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
            dateSelectionSegs={slicedProps.dateSelectionSegs}
            eventResizeSegs={slicedProps.eventResize ? slicedProps.eventResize.segs : null}
            slotWidth={slotWidth}
          />
          <div className={joinClassNames(options.timelineTopClass)} />
          <TimelineFg
            layout={lane.place(slicedProps.fgEventSegs, context, tDateProfile, slotWidth)}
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
          {enableNowIndicator && (
            <TimelineNowIndicator
              tDateProfile={tDateProfile}
              nowMs={props.nowMs}
              slotWidth={slotWidth}
            />
          )}
        </div>
      </Grid>
      <Ruler widthRef={setTotalWidth} />
    </ViewContainer>
  )
})
