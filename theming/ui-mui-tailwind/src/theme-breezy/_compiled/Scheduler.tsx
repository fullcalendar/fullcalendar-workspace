import React from 'react'
import adaptivePlugin from '@fullcalendar/react-scheduler/adaptive'
import scrollGridPlugin from '@fullcalendar/react-scheduler/scrollgrid'
import timelinePlugin from '@fullcalendar/react-scheduler/timeline'
import resourceTimelinePlugin from '@fullcalendar/react-scheduler/resource-timeline'
import resourceTimeGridPlugin from '@fullcalendar/react-scheduler/resource-timegrid'
import resourceDayGridPlugin from '@fullcalendar/react-scheduler/resource-daygrid'
import { eventCalendarPlugins } from './EventCalendar'
import SchedulerNoPlugins, { type SchedulerNoPluginsProps } from './SchedulerNoPlugins'

const schedulerOnlyPlugins = [
  adaptivePlugin,
  scrollGridPlugin,
  timelinePlugin,
  resourceTimelinePlugin,
  resourceTimeGridPlugin,
  resourceDayGridPlugin,
]

const schedulerAvailableViews = [
  'resourceTimelineDay',
  'resourceTimelineWeek',
]

export interface SchedulerProps extends Omit<SchedulerNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}

/*
SchedulerNoPlugins, with every plugin, the event calendar's and the scheduler's, and its default views
*/
export default function Scheduler({
  availableViews = schedulerAvailableViews,
  plugins: userPlugins = [],
  ...restProps
}: SchedulerProps) {
  return (
    <SchedulerNoPlugins
      availableViews={availableViews}
      plugins={[...eventCalendarPlugins, ...schedulerOnlyPlugins, ...userPlugins]}
      {...restProps}
    />
  )
}
