import { memo } from 'react'
import {
  BgEvent,
  renderFill,
  DateEnv,
  ViewOptionsRefined,
  getEventRangeMeta,
  Dictionary,
  buildEventRangeKey,
  EventRangeProps,
  useDateEnv,
  useViewOptions,
  DayRange,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { computeSegHorizontals } from '../timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../slot-estimate'
import { TimelineRange } from '../TimelineLaneSlicer'
import { TimelineDateProfile } from '../timeline-date-profile'

export interface TimelineBgProps {
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange

  // content
  bgEventSegs: (TimelineRange & EventRangeProps)[] | null // can be null :(
  businessHourSegs: (TimelineRange & EventRangeProps)[] | null // can be null :(
  dateSelectionSegs: (TimelineRange & EventRangeProps)[] | null // can be null :(
  eventResizeSegs: (TimelineRange & EventRangeProps)[] | null
  renderProps?: Dictionary // so can include a resource

  // dimensions
  slotWidth: number | undefined

  // virtualization (optional)
  clipStart?: number
  clipEnd?: number
}

export const TimelineBg = memo(function TimelineBg(props: TimelineBgProps) {
  const dateEnv = useDateEnv()
  const options = useViewOptions()
  let highlightSeg = [].concat(props.eventResizeSegs || [], props.dateSelectionSegs || [])

  return (
    <>
      {renderSegs(props, dateEnv, options, props.businessHourSegs || [], 'non-business')}
      {renderSegs(props, dateEnv, options, props.bgEventSegs || [], 'bg-event')}
      {renderSegs(props, dateEnv, options, highlightSeg, 'highlight')}
    </>
  )
})

function renderSegs(
  props: TimelineBgProps,
  dateEnv: DateEnv,
  options: ViewOptionsRefined,
  segs: (TimelineRange & EventRangeProps)[],
  fillType: string,
) {
  const { tDateProfile, todayRange } = props
  const clipStart = props.clipStart ?? 0
  const clipEnd = props.clipEnd ?? Infinity
  // fills follow the same assumed-then-measured path as events, so the first
  // paint isn't missing its background while the foreground is present
  const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH

  return (
    <>
      {segs.map((seg) => {
        // The complement shrinks when the event expands. Business hours and selections
        // retain their own boundaries regardless of display precision.
        const rounding = fillType !== 'bg-event' ? 'none'
          : seg.eventRange.ui.display === 'inverse-background' ? 'in' : 'out'
        const horizontal = computeSegHorizontals(seg, undefined, dateEnv, tDateProfile, slotWidth, 0, Infinity, rounding)

        if (horizontal) {
          let { start, end } = horizontal
          start = Math.max(start, clipStart)
          end = Math.min(end, clipEnd)

          if (start < end) {
            return (
              <div
                key={buildEventRangeKey(seg.eventRange)}
                aria-hidden // fills, including bg events, are decorative. hidden from screen readers
                className={classNames.fillY}
                style={{
                  insetInlineStart: start - clipStart,
                  width: end - start,
                }}
              >
                {fillType === 'bg-event' ? (
                  <BgEvent
                    eventRange={seg.eventRange}
                    isStart={seg.isStart}
                    isEnd={seg.isEnd}
                    isVertical={false}
                    renderProps={props.renderProps}
                    {...getEventRangeMeta(seg.eventRange, todayRange, dateEnv.zone, props.nowMs)}
                  />
                ) : (
                  renderFill(fillType, options)
                )}
              </div>
            )
          }
        }
      })}
    </>
  )
}
