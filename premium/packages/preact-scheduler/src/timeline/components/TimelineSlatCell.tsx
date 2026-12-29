import { SlotLaneInfo, joinClassNames } from '@fullcalendar/preact/public-api'
import {
  PlainMs,
  isInt,
  useRenderHookEl,
  useViewContext,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import { memo } from 'react'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile } from '../timeline-date-profile'
import { SlotMetaProps, useSlotMeta } from '../slot-meta'

export interface TimelineSlatCellProps extends SlotMetaProps {
  date: PlainMs
  activeDate?: PlainMs | null
  start?: ZonedMs // see TimelineSlot
  tDateProfile: TimelineDateProfile
  isMajor: boolean
  borderStart: boolean

  // dimensions
  width: number | undefined // always provided. if pending, use `undefined`
}

export const TimelineSlatCell = memo(function TimelineSlatCell(props: TimelineSlatCellProps) {
  let context = useViewContext()
  let { dateEnv, options } = context
  let { date, tDateProfile, isMajor } = props
  let dateMeta = useSlotMeta(date, props.start, props.activeDate, props)

  let isMinor =
    tDateProfile.isTimeScale &&
    !isInt(dateEnv.countDurationsBetween(
      tDateProfile.normalizedRange.start,
      date,
      tDateProfile.labelInterval,
    ))

  let renderProps: SlotLaneInfo = {
    ...dateMeta,
    isMajor,
    isMinor,
    view: context.viewApi,
  }
  let renderHookEl = useRenderHookEl({
    classGenerator: options.slotLaneClass,
    didMount: options.slotLaneDidMount,
    willUnmount: options.slotLaneWillUnmount,
    renderProps,
  })

  return (
    <div
      ref={renderHookEl.ref}
      className={joinClassNames(
        classNames.noMargin,
        classNames.noPadding,
        classNames.alignStart, // shrinks width of InnerContent
        classNames.borderlessY,
        classNames.borderlessEnd,
        !props.borderStart && classNames.borderlessStart,
        classNames.internalTimelineSlot,
        renderHookEl.className,
      )}
      data-date={dateEnv.formatIso(date, {
        omitTimeZoneOffset: true,
        omitTime: !tDateProfile.isTimeScale,
      })}
      aria-current={dateMeta.isToday ? 'date' : undefined}
      style={{
        width: props.width,
      }}
    />
  )
})
