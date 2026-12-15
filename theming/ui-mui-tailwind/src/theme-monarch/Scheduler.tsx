import React from 'react'
import { eventCalendarPlugins } from '@fullcalendar/theme-common/event-calendar'
import { schedulerAvailableViews, schedulerOnlyPlugins } from '@fullcalendar/theme-common/scheduler'
import SchedulerNoPlugins from './SchedulerNoPlugins'
import type { SchedulerProps } from '../lib/scheduler-props'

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
