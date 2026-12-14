import { memo, useMemo } from 'react'
import { joinClassNames } from '../../util/html'
import { useViewContext } from '../../context/useViewContext'
import { buildDateStr } from '../../views/nav-link'
import type { PlainMs } from '../../datelib/marker'
import type { ZonedMs } from '../../datelib/time-zone'
import type { DayRange } from '../../datelib/date-range'
import type { EventRangeProps } from '../../event-segs/event-ranges'
import { generateClassName } from '../../render-hook/render-hook-types'
import { getDateMeta } from '../../date-profile/date-meta'
import { getEventRangeMeta } from '../../events/components/event-display-info'
import { sortEventSegs } from '../../event-segs/event-ranges'
import classNames from '../../styles.module.css'
import { ListDayHeader } from "./ListDayHeader"
import { ListEvent } from "./ListEvent"

export interface ListSeg {
  // view-sliced whole-day span
  slicedStart: PlainMs
  slicedEnd: PlainMs
  isStart: boolean
  isEnd: boolean

  dayIndex: number
}

export interface ListDayProps {
  dayDate: PlainMs
  nowMs: ZonedMs
  todayRange: DayRange
  segs: (ListSeg & EventRangeProps)[]
  isFirst: boolean
  isLast: boolean
  forPrint: boolean
}

export const ListDay = memo(function ListDay(props: ListDayProps) {
  const context = useViewContext()
  const { todayRange } = props
  const { options, dateEnv } = context
  const { zone } = dateEnv

  const dateMeta = useMemo(
    () => getDateMeta(props.dayDate, dateEnv, undefined, todayRange),
    [props.dayDate, dateEnv, todayRange],
  )
  const segs = useMemo(() => sortEventSegs(props.segs, options.eventOrder, zone), [props.segs, options.eventOrder, zone])
  const fullDateStr = buildDateStr(context, props.dayDate)
  const listDayData = {
    ...dateMeta,
    isFirst: props.isFirst,
    isLast: props.isLast,
    view: context.viewApi,
  }
  const listDayEventsData = {
    ...dateMeta,
    view: context.viewApi,
  }

  return (
    <div
      role='listitem'
      aria-label={fullDateStr}
      className={generateClassName(options.listDayClass, listDayData)}
    >
      <ListDayHeader
        dayDate={props.dayDate}
        dateMeta={dateMeta}
        forPrint={props.forPrint}
      />
      <div
        role='list'
        aria-label={options.eventsHint}
        className={joinClassNames(
          generateClassName(options.listDayBodyClass, listDayEventsData),
          classNames.flexCol,
        )}
      >
        {segs.map((seg, index) => {
          const key = seg.eventRange.instance.instanceId
          const isFirst = index === 0
          const isLast = index === segs.length - 1

          return (
            // unstyled list item wraps the event, so the event's own role (link, button) is preserved
            <div key={key} role='listitem' className={classNames.flexCol}>
              <ListEvent
                eventRange={seg.eventRange}
                slicedStart={seg.slicedStart}
                slicedEnd={seg.slicedEnd}
                isStart={seg.isStart}
                isEnd={seg.isEnd}
                isFirst={isFirst}
                isLast={isLast}
                isDragging={false}
                isResizing={false}
                isMirror={false}
                isSelected={false}
                {...getEventRangeMeta(seg.eventRange, todayRange, zone, props.nowMs)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
})
