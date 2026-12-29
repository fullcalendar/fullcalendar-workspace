import { memo } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import { useDateEnv, NowIndicatorHeaderContainer, ZonedMs } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { TimelineDateProfile } from '../timeline-date-profile'
import { indicatorCoord } from '../timeline-positioning'

export interface TimelineNowIndicatorArrowProps {
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs // exact instant. unlike a marker, unambiguous during DST folds

  // dimensions
  slotWidth: number | undefined
}

/*
TODO: DRY with other NowIndicator components
*/
export const TimelineNowIndicatorArrow = memo(function TimelineNowIndicatorArrow(props: TimelineNowIndicatorArrowProps) {
  const dateEnv = useDateEnv()
  const nowDate = dateEnv.zone.toPlain(props.nowMs)

  const xStyle = props.slotWidth == null
    ? {}
    : { insetInlineStart: indicatorCoord(props.nowMs, dateEnv, props.tDateProfile, props.slotWidth) }

  return (
    <div
      // crop any overflow that the arrow/line might cause
      // TODO: just do this on the entire canvas within the scroller
      className={joinClassNames(
        classNames.fill,
        classNames.crop,
        classNames.pointerEventsNone,
        classNames.z2,
      )}
    >
      <NowIndicatorHeaderContainer
        className={classNames.abs}
        style={xStyle}
        date={nowDate}
      />
    </div>
  )
})
