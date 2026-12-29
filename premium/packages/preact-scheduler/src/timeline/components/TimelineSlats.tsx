import { memo } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile } from '../timeline-date-profile'
import { SlotMetaProps } from '../slot-meta'
import { TimelineSlatCell } from './TimelineSlatCell'

export interface TimelineSlatsProps extends SlotMetaProps {
  tDateProfile: TimelineDateProfile

  // virtualization (optional)
  slatStartIndex?: number
  slatCount?: number

  // dimensions
  height?: number
  slotWidth: number | undefined
  clipStart?: number
}

export const TimelineSlats = memo(function TimelineSlats(props: TimelineSlatsProps) {
  let { tDateProfile, slotWidth, slatStartIndex, slatCount } = props
  let { slots } = tDateProfile

  slatStartIndex = props.slatStartIndex || 0
  if (slatStartIndex || slatCount !== undefined) {
    slots = slots.slice(slatStartIndex, slatStartIndex + slatCount)
  }

  return (
    <div
      aria-hidden
      className={joinClassNames(
        classNames.flexRow,
        classNames.fillY,
      )}
      style={{
        height: props.height,
        width: (props.slotWidth ?? 0) * slots.length,
        insetInlineStart: -(props.clipStart ?? 0),
      }}
    >
      {slots.map((slot, i) => {
        const slatIndex = slatStartIndex + i

        return (
          <TimelineSlatCell
            key={slot.key}
            date={slot.date}
            activeDate={slot.activeDate}
            start={slot.range?.start}
            dateProfile={props.dateProfile}
            tDateProfile={tDateProfile}
            nowDate={props.nowDate}
            nowMs={props.nowMs}
            todayRange={props.todayRange}
            isMajor={slot.isMajor}
            borderStart={Boolean(slatIndex)}

            // dimensions
            width={slotWidth}
          />
        )
      })}
    </div>
  )
})
