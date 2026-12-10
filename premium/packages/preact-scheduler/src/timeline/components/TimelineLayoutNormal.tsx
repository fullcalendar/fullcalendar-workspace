import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  computeViewBorderless,
  DateMarker,
  DateProfile,
  DateRange,
  FooterScrollbar,
  generateClassName,
  getFooterScrollbarSticky,
  getIsHeightAuto,
  getTableHeaderSticky,
  Hit,
  RefMap,
  Ruler,
  Scroller,
  ScrollerInterface,
  setRef,
  SlicedProps,
  ViewContainer,
  useHitTarget,
  useMeasuredState,
  useViewContext,
  useAfterSize,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { ScrollerSyncer } from '../../scrollgrid/ScrollerSyncer'
import { TimelineDateProfile, isNowInTimelineRange } from '../timeline-date-profile'
import { TimelineRange } from '../TimelineLaneSlicer'
import { computeTimelineHitData } from '../timeline-positioning'
import { TimelineBg } from './TimelineBg'
import { TimelineFg } from './TimelineFg'
import { TimelineHeaderRow } from './TimelineHeaderRow'
import { TimelineNowIndicatorArrow } from './TimelineNowIndicatorArrow'
import { TimelineNowIndicatorLine } from './TimelineNowIndicatorLine'
import { TimelineSlats } from './TimelineSlats'
import { getTimelineSlotEl } from './timeline-slot-el'

export interface TimelineLayoutNormalProps {
  className?: string
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowDate: DateMarker
  nowMs: number
  todayRange: DateRange
  slicedProps: SlicedProps<TimelineRange>
  canvasWidth: number | undefined
  slotWidth: number | undefined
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
  const headerScrollerRef = useRef<Scroller | null>(null)
  const bodyScrollerRef = useRef<Scroller | null>(null)
  const footerScrollerRef = useRef<Scroller | null>(null)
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
  const { tDateProfile, nowDate, todayRange, slicedProps, slotWidth, canvasWidth } = props
  const { cellRows } = tDateProfile
  const verticalScrolling = !getIsHeightAuto(options)
  const tableHeaderSticky = getTableHeaderSticky(options)
  const footerScrollbarSticky = getFooterScrollbarSticky(options)
  const endScrollbarWidth = (totalWidth != null && props.clientWidth != null)
    ? totalWidth - props.clientWidth
    : undefined

  // the time syncer: header, body and footer scroll together. the view owns the scroll target
  const syncerRef = useRef<ScrollerSyncer | null>(null)

  // each mount, including a shown <Activity> and a Strict Mode replay
  useLayoutEffect(() => {
    const syncer = new ScrollerSyncer(true) // horizontal=true
    syncer.handleChildren(getScrollers())
    syncerRef.current = syncer
    setRef(props.timeScrollerRef, syncer)

    return () => {
      setRef(props.timeScrollerRef, null)
      syncer.destroy()
    }
  }, [])

  // every commit, for scrollers that came or went
  useLayoutEffect(() => {
    syncerRef.current.handleChildren(getScrollers())
  })

  function getScrollers() {
    return [
      headerScrollerRef.current,
      bodyScrollerRef.current,
      footerScrollerRef.current,
    ]
  }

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
          layer: 0,
        }
      }

      return null
    },
  })

  const enableNowIndicator =
    options.nowIndicator &&
    slotWidth != null &&
    isNowInTimelineRange(nowDate, props.dateProfile, tDateProfile)

  return (
    <ViewContainer
      viewSpec={context.viewSpec}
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
      <div
        className={joinClassNames(
          generateClassName(options.tableHeaderClass, {
            isSticky: tableHeaderSticky,
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns: 0,
          }),
          classNames.flexCol,
          tableHeaderSticky && classNames.tableHeaderSticky,
          classNames.z1,
        )}
      >
        <Scroller
          horizontal
          hideScrollbars
          className={classNames.flexRow}
          ref={headerScrollerRef}
        >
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
                  key={rowIndex}
                  dateProfile={props.dateProfile}
                  tDateProfile={tDateProfile}
                  nowDate={nowDate}
                  nowMs={props.nowMs}
                  todayRange={todayRange}
                  rowLevel={rowLevel}
                  cells={cells}
                  slotWidth={slotWidth}
                  innerWidthRef={headerRowInnerWidthMap.createRef(rowIndex)}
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
        <div
          className={generateClassName(options.slotHeaderDividerClass, {
            inTableHeader: true,
            options: { dayMinWidth: options.dayMinWidth },
          })}
        />
      </div>

      <Scroller
        vertical={verticalScrolling}
        horizontal
        hideScrollbars={footerScrollbarSticky}
        className={joinClassNames(
          generateClassName(options.tableBodyClass, {
            borderlessX,
            borderlessTop,
            borderlessBottom,
            multiMonthColumns: 0,
          }),
          classNames.flexCol,
          verticalScrolling && classNames.liquid,
          classNames.z0,
        )}
        ref={bodyScrollerRef}
        clientWidthRef={props.clientWidthRef}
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
            nowDate={nowDate}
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
            dateProfile={props.dateProfile}
            tDateProfile={tDateProfile}
            nowDate={nowDate}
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
            <TimelineNowIndicatorLine
              tDateProfile={tDateProfile}
              nowMs={props.nowMs}
              slotWidth={slotWidth}
            />
          )}
        </div>
      </Scroller>

      {Boolean(footerScrollbarSticky) && (
        <FooterScrollbar
          isSticky
          canvasWidth={canvasWidth}
          scrollerRef={footerScrollerRef}
        />
      )}

      <Ruler widthRef={setTotalWidth} />
    </ViewContainer>
  )
})
