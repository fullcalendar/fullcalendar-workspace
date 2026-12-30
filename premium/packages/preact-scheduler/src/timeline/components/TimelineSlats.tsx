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
  slatEndIndex?: number

  // dimensions
  slotWidth: number | undefined
}

export const TimelineSlats = memo(function TimelineSlats(props: TimelineSlatsProps) {
  const { tDateProfile, slotWidth, slatStartIndex = 0 } = props
  const slots = tDateProfile.slots.slice(slatStartIndex, props.slatEndIndex)

  return (
    <div
      aria-hidden
      className={joinClassNames(
        classNames.flexRow,
        classNames.fillY,
      )}
      style={{
        width: (slotWidth ?? 0) * slots.length,
        insetInlineStart: 0,
      }}
    >
      {slots.map((slot, i) => {
        const slatIndex = slatStartIndex + i

        return (
          <TimelineSlatCell
            key={slot.key}
            date={slot.date}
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
