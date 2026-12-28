import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  DateProfile,
  SplittableProps,
  useRenderHookEl,
  DayRange,
  ZonedMs,
} from '@fullcalendar/preact/protected-api'
import { memo } from 'react'
import classNames from '@fullcalendar/preact/protected-styles'
import { Resource } from '../../../resource/resource'
import { TimelinePrintFg } from '../../../timeline/components/TimelinePrintFg'
import { TimelineDateProfile } from '../../../timeline/timeline-date-profile'
import { type AriaCellInput, buildAriaCellAttrs, getAriaCellRole } from '../aria'
import { renderResourceLaneInner, useResourceLane } from './ResourceLane'

export interface ResourcePrintLaneProps extends SplittableProps, AriaCellInput {
  resource: Resource
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  nowMs: ZonedMs
  todayRange: DayRange
  slotWidth: number | undefined
  borderBottom: boolean
}

/*
A resource's lane for print. Its events are in bands, so it can break across pages
*/
export const ResourcePrintLane = memo(function ResourcePrintLane(props: ResourcePrintLaneProps) {
  const { resource } = props
  const lane = useResourceLane(resource, props, props.dateProfile, props.tDateProfile)
  const { options, slicedProps } = lane

  // before the cell's render hooks, as in ResourceLane
  const inner = renderResourceLaneInner(
    lane,
    props,
    undefined,
    undefined,
    <TimelinePrintFg
      dateProfile={props.dateProfile}
      tDateProfile={props.tDateProfile}
      nowMs={props.nowMs}
      todayRange={props.todayRange}
      fgEventSegs={slicedProps.fgEventSegs}
      eventSelection={slicedProps.eventSelection}
      dateSpanProps={lane.dateSpanProps}
      renderProps={lane.eventRenderProps}
      slotWidth={props.slotWidth}
    />,
  )
  const renderHookEl = useRenderHookEl({
    classGenerator: options.resourceLaneClass,
    didMount: options.resourceLaneDidMount,
    willUnmount: options.resourceLaneWillUnmount,
    renderProps: lane.renderProps,
  })

  return (
    <div
      {...buildAriaCellAttrs(props)}
      role={getAriaCellRole(props)}
      data-resource-id={resource.id}
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.noMargin,
        classNames.noPadding,
        classNames.contentBox,
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.borderBottom && classNames.borderlessBottom,
        classNames.rel, // for the background
      )}
    >
      {inner}
    </div>
  )
})
