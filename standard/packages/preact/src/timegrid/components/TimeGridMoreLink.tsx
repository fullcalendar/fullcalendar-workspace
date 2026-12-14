import { CssDimValue } from '../../scrollgrid/layout-options'
import { joinClassNames } from '../../util/html'
import { MoreLinkContainer } from '../../more-link/MoreLinkContainer'
import { memo } from 'react'
import { Dictionary } from '../../util/object'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { DayRange } from '../../datelib/date-range'
import { ZonedMs } from '../../datelib/time-zone'
import { useViewContext } from '../../context/useViewContext'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { EventRangeProps } from '../../event-segs/event-ranges'
import classNames from '../../styles.module.css'
import { renderPlainFgSegs } from './TimeGridCol' // BAD
import { TimeGridRange } from '../../day-table/time-grid-range'

export interface TimeGridMoreLinkProps {
  hiddenSegs: (TimeGridRange & EventRangeProps)[]
  top: CssDimValue
  height: CssDimValue
  dateSpanProps?: Dictionary
  renderProps?: Dictionary // so can include a resource
  dateProfile: DateProfile
  todayRange: DayRange
  nowMs: ZonedMs
  eventSelection: string
  eventDrag: SlicedEventInteraction<TimeGridRange>
  eventResize: SlicedEventInteraction<TimeGridRange>
  isNarrow: boolean
  isMicro: boolean
}

export const TimeGridMoreLink = memo(function TimeGridMoreLink(props: TimeGridMoreLinkProps) {
  const context = useViewContext()

  return (
    <div // the "harness"
      role='listitem'
      className={joinClassNames(
        classNames.abs,
        classNames.flexCol,
        classNames.end0,
        classNames.z9999,
      )}
      style={{
        top: props.top,
        height: props.height,
      }}
    >
      <MoreLinkContainer
        className={classNames.liquid}
        display='column'
        allDayDate={null}
        segs={props.hiddenSegs}
        hiddenSegs={props.hiddenSegs}
        dateSpanProps={props.dateSpanProps}
        renderProps={props.renderProps}
        dateProfile={props.dateProfile}
        todayRange={props.todayRange}
        popoverContent={() => renderPlainFgSegs(props.hiddenSegs, props, context, /* isMirror = */ false)}
        forceTimed={true}
        isNarrow={props.isNarrow}
        isMicro={props.isMicro}
      />
    </div>
  )
})
