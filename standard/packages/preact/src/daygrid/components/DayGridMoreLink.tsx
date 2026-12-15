import { MoreLinkContainer } from '../../more-link/MoreLinkContainer'
import { PlainMs } from '../../datelib/marker'
import { DayRange } from '../../datelib/date-range'
import { Dictionary } from '../../util/object'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { useViewContext } from '../../context/useViewContext'
import { getEventRangeMeta } from '../../events/components/event-display-info'
import { SlicedCoordRange } from '../../event-segs/coord-range'
import { DayGridEvent } from './DayGridEvent'
import { memo, type RefObject } from 'react'
import { DayRowEventRange, DayRowEventRangePart } from '../day-row-range'
import { DAY_GRID_CELL_CONTENT_Z_CLASS } from './z-index'
import { joinClassNames } from '../../util/html'

export interface DayGridMoreLinkProps {
  className?: string
  allDayDate: PlainMs
  segs: DayRowEventRangePart[]
  hiddenSegs: DayRowEventRange[]
  alignElRef: RefObject<HTMLElement>
  alignParentTop: string // for popover
  dateSpanProps?: Dictionary
  renderProps?: Dictionary // so can include a resource
  dateProfile: DateProfile
  todayRange: DayRange
  eventSelection: string
  eventDrag: SlicedEventInteraction<SlicedCoordRange> | null
  eventResize: SlicedEventInteraction<SlicedCoordRange> | null
  isNarrow: boolean
  isMicro: boolean
}

export const DayGridMoreLink = memo(function DayGridMoreLink(props: DayGridMoreLinkProps) {
  const { dateEnv } = useViewContext()

  return (
    <MoreLinkContainer
      display='row'
      className={joinClassNames(props.className, DAY_GRID_CELL_CONTENT_Z_CLASS)}
      isNarrow={props.isNarrow}
      isMicro={props.isMicro}
      dateProfile={props.dateProfile}
      todayRange={props.todayRange}
      allDayDate={props.allDayDate}
      segs={props.segs}
      hiddenSegs={props.hiddenSegs}
      alignElRef={props.alignElRef}
      alignParentTop={props.alignParentTop}
      dateSpanProps={props.dateSpanProps}
      renderProps={props.renderProps}
      popoverContent={() => (
        <>
          {props.segs.map((seg) => {
            let { eventRange } = seg
            let { instanceId } = eventRange.instance
            let isDragging = Boolean(props.eventDrag && props.eventDrag.affectedInstances[instanceId])
            let isResizing = Boolean(props.eventResize && props.eventResize.affectedInstances[instanceId])
            let isInvisible = isDragging || isResizing

            return (
              <div
                key={instanceId}
                role='listitem'
                style={{
                  visibility: isInvisible ? 'hidden' : undefined,
                }}
              >
                <DayGridEvent
                  eventRange={eventRange}
                  daySpan={seg.end - seg.start}
                  isStart={seg.isStart}
                  isEnd={seg.isEnd}
                  isDragging={isDragging}
                  isResizing={isResizing}
                  isMirror={false}
                  isSelected={instanceId === props.eventSelection}
                  defaultDisplayEventEnd={false}
                  disableResizing // the popover shows one day, so a resize has nowhere to go, as in the time grid's popover
                  renderProps={props.renderProps}
                  {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone)}
                />
              </div>
            )
          })}
        </>
      )}
    />
  )
})
