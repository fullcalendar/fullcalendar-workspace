import React from 'react'
import adaptivePlugin from '@fullcalendar/react-scheduler/adaptive'
import resourceTimelinePlugin from '@fullcalendar/react-scheduler/resource-timeline'
import interactionPlugin from '@fullcalendar/react/interaction'
import SchedulerNoPlugins, { type SchedulerNoPluginsProps } from './SchedulerNoPlugins'

const plugins = [
  adaptivePlugin,
  interactionPlugin,
  resourceTimelinePlugin,
]
const defaultAvailableViews = [
  'resourceTimelineDay',
  'resourceTimelineWeek',
]
const navLinkDayClick = 'resourceTimelineDay'
const navLinkWeekClick = 'resourceTimelineWeek'

export interface ResourceTimelineProps extends Omit<SchedulerNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}

/*
SchedulerNoPlugins, with the resource timeline's plugins and default views
*/
export default function ResourceTimeline({
  availableViews = defaultAvailableViews,
  plugins: userPlugins = [],
  ...restProps
}: ResourceTimelineProps) {
  return (
    <SchedulerNoPlugins
      availableViews={availableViews}
      navLinkDayClick={navLinkDayClick}
      navLinkWeekClick={navLinkWeekClick}
      plugins={[...plugins, ...userPlugins]}
      {...restProps}
    />
  )
}
