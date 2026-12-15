import React from 'react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import interactionPlugin from '@fullcalendar/react/interaction'
import multiMonthPlugin from '@fullcalendar/react/multimonth'
import EventCalendarNoPlugins, { type EventCalendarNoPluginsProps } from './EventCalendarNoPlugins'

export const eventCalendarPlugins = [
  dayGridPlugin,
  timeGridPlugin,
  listPlugin,
  interactionPlugin,
  multiMonthPlugin,
]

const eventCalendarAvailableViews = [
  'dayGridMonth',
  'timeGridWeek',
  'timeGridDay',
  'listWeek',
  'multiMonthYear',
]

export interface EventCalendarProps extends Omit<EventCalendarNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}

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
