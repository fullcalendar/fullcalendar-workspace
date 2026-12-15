import React from 'react'
import { eventCalendarAvailableViews, eventCalendarPlugins } from '@fullcalendar/theme-common/event-calendar'
import EventCalendarNoPlugins from './EventCalendarNoPlugins'
import type { EventCalendarProps } from '../lib/event-calendar-props'

/*
EventCalendarNoPlugins, with the standard plugins and their default views
*/
export default function EventCalendar({
  availableViews = eventCalendarAvailableViews,
  plugins: userPlugins = [],
  ...restProps
}: EventCalendarProps) {
  return (
    <EventCalendarNoPlugins
      availableViews={availableViews}
      plugins={[...eventCalendarPlugins, ...userPlugins]}
      {...restProps}
    />
  )
}
