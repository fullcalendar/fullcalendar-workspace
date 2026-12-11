import { memo } from 'react'
import { DateFormatter } from '../../datelib/formatting-interface'
import { createFormatter } from '../../datelib/formatting'
import { EventRenderRange } from '../../event-segs/event-ranges'
import { MinimalEventProps } from '../../events/components/event-display-info'
import { ForegroundEvent } from '../../events/components/ForegroundEvent'
import { listItemEventVariant, rowEventVariant } from '../../events/components/event-variants'

const DEFAULT_TIME_FORMAT: DateFormatter = createFormatter({
  hour: 'numeric',
  minute: '2-digit',
  omitZeroMinute: true,
  meridiem: 'narrow',
})

export interface DayGridEventProps extends MinimalEventProps {
  daySpan: number // the days its range covers in the row
  isNarrow?: boolean
  defaultDisplayEventEnd: boolean
  forcedTimeText?: string
  isListItemResizable?: boolean // the "+N more" popover keeps list-item events resizable, as on main
}

// a DayGrid event: list-item (a dot) or row display, per event
export const DayGridEvent = memo(function DayGridEvent(props: DayGridEventProps) {
  const isListItem = hasListItemDisplay(props.eventRange, props.daySpan, props.isStart, props.isEnd)

  return (
    <ForegroundEvent
      {...props}
      variant={isListItem ? listItemEventVariant : rowEventVariant}
      defaultTimeFormat={DEFAULT_TIME_FORMAT}
      disableResizing={isListItem && !props.isListItemResizable}
    />
  )
})

// displayed as list-item explicitly, or by default when timed and within one day
function hasListItemDisplay(eventRange: EventRenderRange, daySpan: number, isStart: boolean, isEnd: boolean) {
  let { display } = eventRange.ui

  return display === 'list-item' || (
    display === 'auto' &&
    !eventRange.def.allDay &&
    daySpan === 1 && // single-day
    isStart && // "
    isEnd // "
  )
}
