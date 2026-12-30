import {
  ViewProps,
  createViewComponent,
  greatestDurationDenominator,
  useMeasuredState,
  useNow,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import { useMemo, useState } from 'react'
import { buildTimelineDateProfile } from '../timeline-date-profile'
import { computeSlotMinWidth, computeSlotWidth } from '../timeline-positioning'
import { TimelineLaneSlicer } from '../TimelineLaneSlicer'
import { useTimelineScroll } from '../useTimelineScroll'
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

  const timeScroll = useTimelineScroll({
    dateProfile: props.dateProfile,
    tDateProfile,
    slotWidth,
    clientWidth,
    forPrint: props.forPrint,
  })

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
      printScrollX={props.forPrint ? timeScroll.getPrintX() : 0}
      slotLiquid={slotLiquid}
      slotMinWidth={computeSlotMinWidth(tDateProfile.slotsPerLabel, options.slotMinWidth, slotInnerWidth)}
      clientWidthRef={handleClientWidth}
      slotInnerWidthRef={handleSlotInnerWidth}
      onGrid={timeScroll.handleGrid}
    />
  )
}
