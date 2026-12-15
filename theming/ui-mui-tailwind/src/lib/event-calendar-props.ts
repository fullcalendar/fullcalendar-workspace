import type { CalendarOptions } from '@fullcalendar/react'

export interface EventCalendarNoPluginsProps extends Omit<CalendarOptions, 'class' | 'className' | 'headerToolbar' | 'footerToolbar'> {
  className?: string
  availableViews: string[]
  addButton?: {
    isPrimary?: boolean
    text?: string
    hint?: string
    click?: (ev: MouseEvent) => void
  }
}

export interface EventCalendarProps extends Omit<EventCalendarNoPluginsProps, 'availableViews'> {
  availableViews?: string[]
}
