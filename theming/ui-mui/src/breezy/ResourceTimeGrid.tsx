import React from 'react'
import adaptivePlugin from '@fullcalendar/react-scheduler/adaptive'
import interactionPlugin from '@fullcalendar/react/interaction'
import scrollGridPlugin from '@fullcalendar/react-scheduler/scrollgrid'
import resourceTimeGridPlugin from '@fullcalendar/react-scheduler/resource-timegrid'
import SchedulerNoPlugins, { type SchedulerNoPluginsProps } from './SchedulerNoPlugins'

const plugins = [
  adaptivePlugin,
  interactionPlugin,
  scrollGridPlugin,
  resourceTimeGridPlugin,
]
const defaultAvailableViews = [
  'resourceTimeGridDay',
  'resourceTimeGridWeek',
]
const navLinkDayClick = 'resourceTimeGridDay'
const navLinkWeekClick = 'resourceTimeGridWeek'

export interface ResourceTimeGridProps extends Omit<SchedulerNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}

/*
SchedulerNoPlugins, with the resource time grid's plugins and default views
*/
export default function ResourceTimeGrid({
  availableViews = defaultAvailableViews,
  plugins: userPlugins = [],
  ...restProps
}: ResourceTimeGridProps) {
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
