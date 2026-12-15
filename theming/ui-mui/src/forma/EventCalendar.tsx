import React from 'react'
import type { PluginInput } from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import interactionPlugin from '@fullcalendar/react/interaction'
import multiMonthPlugin from '@fullcalendar/react/multimonth'
import EventCalendarNoPlugins, { type EventCalendarNoPluginsProps } from './EventCalendarNoPlugins'

const plugins: PluginInput[] = [
  dayGridPlugin,
  timeGridPlugin,
  listPlugin,
  interactionPlugin,
  multiMonthPlugin,
]
const defaultAvailableViews = [
  'dayGridMonth',
  'timeGridWeek',
  'timeGridDay',
  'listWeek',
  'multiMonthYear',
]
const navLinkDayClick = 'timeGridDay'
const navLinkWeekClick = 'timeGridWeek'

export interface EventCalendarProps extends Omit<EventCalendarNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}

/*
EventCalendarNoPlugins, with the standard plugins and their default views
*/
export default function EventCalendar({
  availableViews = defaultAvailableViews,
  plugins: userPlugins = [],
  ...restProps
}: EventCalendarProps) {
  return (
    <EventCalendarNoPlugins
      availableViews={availableViews}
      navLinkDayClick={navLinkDayClick}
      navLinkWeekClick={navLinkWeekClick}
      plugins={[...plugins, ...userPlugins]}
      {...restProps}
    />
  )
}
