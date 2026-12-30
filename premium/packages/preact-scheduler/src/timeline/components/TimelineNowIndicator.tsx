import { memo } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import { useDateEnv, NowIndicatorDot, NowIndicator, ZonedMs } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile } from '../timeline-date-profile'
import { indicatorCoord } from '../timeline-positioning'

interface TimelineNowIndicatorProps {
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs // exact instant, unambiguous during DST folds
  slotWidth: number | undefined
  header?: boolean
  clipStart?: number
}

export const TimelineNowIndicator = memo(function TimelineNowIndicator(props: TimelineNowIndicatorProps) {
  const dateEnv = useDateEnv()
  const style = props.slotWidth == null
    ? {}
    : { insetInlineStart: indicatorCoord(props.nowMs, dateEnv, props.tDateProfile, props.slotWidth) - (props.clipStart ?? 0) }

  return (
    <NowIndicator
      header={props.header}
      date={dateEnv.zone.toPlain(props.nowMs)}
      style={style}
      lineClassName={joinClassNames(classNames.fillY, classNames.noMarginY, classNames.borderlessY)}
    >
      {!props.header && (
        <div className={joinClassNames(classNames.flexCol, classNames.fillY)} style={style}>
          {/* Keep sticky positioning off the dot itself because it has negative margins. */}
          <div className={classNames.stickyT}>
            <NowIndicatorDot />
          </div>
        </div>
      )}
    </NowIndicator>
  )
})
