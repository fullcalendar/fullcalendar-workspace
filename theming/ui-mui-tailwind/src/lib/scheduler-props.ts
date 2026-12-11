import type { EventCalendarNoPluginsProps } from './event-calendar-props'

export interface SchedulerNoPluginsProps extends EventCalendarNoPluginsProps {}

export interface SchedulerProps extends Omit<SchedulerNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}
