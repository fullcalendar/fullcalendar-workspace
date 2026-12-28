import { Duration } from '@fullcalendar/preact/public-api'
import {
  ScrollerInterface,
  ViewProps,
  createViewComponent,
  greatestDurationDenominator,
  useInitialScroll,
  useMeasuredState,
  useNow,
  useViewContext,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import { useMemo, useRef, useState } from 'react'
import { buildTimelineDateProfile } from '../timeline-date-profile'
import { clampScrollX, computeSlotMinWidth, computeSlotWidth, computeTimelineScrollX, timeToScrollX } from '../timeline-positioning'
import { TimelineLaneSlicer } from '../TimelineLaneSlicer'
import { TimelineLayout } from './TimelineLayout'

// memoized on its props, and marked as a view (see createViewComponent)
export const TimelineView = createViewComponent(TimelineViewBody)

function TimelineViewBody(props: ViewProps) {
  const context = useViewContext()
  const { options } = context
  const [clientWidth, handleClientWidth] = useMeasuredState()
  const [slotInnerWidth, handleSlotInnerWidth] = useMeasuredState()

  /* date */

  const tDateProfile = useMemo(
    () => buildTimelineDateProfile(
      props.dateProfile,
      context.dateEnv,
      options,
      context.dateProfileGenerator,
    ),
    [props.dateProfile, context.dateEnv, options, context.dateProfileGenerator],
  )
  let { unit: timerUnit, value: timerUnitValue } = greatestDurationDenominator(tDateProfile.slotDuration)
  const { nowDate, todayRange, nowMs } = useNow(timerUnit, timerUnitValue)

  /* table positions */

  const [canvasWidth, slotWidth, slotLiquid] = useMemo(
    () => computeSlotWidth(
      tDateProfile.slotCnt,
      tDateProfile.slotsPerLabel,
      options.slotMinWidth,
      slotInnerWidth, // is ACTUALLY the label width. rename?
      clientWidth,
    ),
    [tDateProfile.slotCnt, tDateProfile.slotsPerLabel, options.slotMinWidth, slotInnerWidth, clientWidth],
  )

  /* time scroll */

  const timeScrollerRef = useRef<ScrollerInterface | null>(null)
  const maxHScroll = (canvasWidth != null && clientWidth != null)
    ? Math.max(0, canvasWidth - clientWidth)
    : undefined
  const timeScroll = useInitialScroll<Duration>({
    scrollerRef: timeScrollerRef,
    isEnabled: !props.forPrint,
    createInitial: () => options.scrollTime,
    resetKey: props.dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project: (time) => slotWidth != null
      ? { x: timeToScrollX(time, context.dateEnv, props.dateProfile, tDateProfile, slotWidth) }
      : undefined,
    clamp: (coords) => ({ x: clampScrollX(coords.x, maxHScroll) }),
    isUserScroll: (isDevice) => isDevice,
    readPosition: (scroller) => ({ x: scroller.x }),
  })

  // the grid hands out its scroller once it's measured, after this component's commit
  const [handleTimeScroller] = useState(() => (scroller: ScrollerInterface | null) => {
    timeScrollerRef.current = scroller
    timeScroll.handleScroller()
  })

  useIsomorphicLayoutEffect(() => {
    timeScroll.handleGeometry()
  }, [props.dateProfile, slotWidth, maxHScroll])

  const { emitter } = context
  useIsomorphicLayoutEffect(() => {
    emitter.on('_timeScrollRequest', timeScroll.scrollToLogical)

    return () => {
      emitter.off('_timeScrollRequest', timeScroll.scrollToLogical)
    }
  }, [emitter])

  /* sliced */

  const [slicer] = useState(() => new TimelineLaneSlicer())
  let slicedProps = slicer.sliceProps(
    props,
    tDateProfile.isTimeScale ? null : options.nextDayThreshold,
    context,
    props.dateProfile,
    context.dateProfileGenerator,
    tDateProfile,
    context.dateEnv,
  )

  // where the screen was scrolled to. a reset this render causes isn't applied until its effects
  const getPrintScrollX = () => computeTimelineScrollX(
    (options.scrollTimeReset && timeScroll.isResetPending(props.dateProfile))
      ? { logical: options.scrollTime }
      : timeScroll.getTarget(),
    context.dateEnv,
    props.dateProfile,
    tDateProfile,
    slotWidth,
    maxHScroll,
  ) ?? 0

  return (
    <TimelineLayout
      className={props.className}
      dateProfile={props.dateProfile}
      tDateProfile={tDateProfile}
      nowDate={nowDate}
      nowMs={nowMs}
      todayRange={todayRange}
      slicedProps={slicedProps}
      slotWidth={slotWidth}
      forPrint={props.forPrint}
      printCanvasWidth={canvasWidth}
      printScrollX={props.forPrint ? getPrintScrollX() : 0}
      slotLiquid={slotLiquid}
      slotMinWidth={computeSlotMinWidth(tDateProfile.slotsPerLabel, options.slotMinWidth, slotInnerWidth)}
      clientWidthRef={handleClientWidth}
      slotInnerWidthRef={handleSlotInnerWidth}
      timeScrollerRef={handleTimeScroller}
    />
  )
}
