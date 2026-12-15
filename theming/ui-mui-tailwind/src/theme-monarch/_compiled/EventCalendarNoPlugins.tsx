import React from 'react'
import { type CalendarOptions, useCalendarController } from '@fullcalendar/react'
import EventCalendarFrame, { getViewsHeight } from './EventCalendarFrame'
import EventCalendarViews from './EventCalendarViews'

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

/*
The event calendar in the theme's frame and toolbar, with only the plugins passed in `plugins`.
`availableViews` are the toolbar's view buttons, and the first is the initial view
*/
export default function EventCalendarNoPlugins({
  availableViews,
  addButton,
  className,
  height,
  contentHeight,
  direction,
  ...restOptions
}: EventCalendarNoPluginsProps) {
  const controller = useCalendarController()

  return (
    <EventCalendarFrame
      controller={controller}
      availableViews={availableViews}
      addButton={addButton}
      className={className}
      height={height}
      contentHeight={contentHeight}
      direction={direction}
      borderless={restOptions.borderless}
      borderlessX={restOptions.borderlessX}
      borderlessTop={restOptions.borderlessTop}
      borderlessBottom={restOptions.borderlessBottom}
    >
      <EventCalendarViews
        height={getViewsHeight(height, contentHeight)}
        initialView={availableViews[0]}
        controller={controller}
        {...restOptions}
      />
    </EventCalendarFrame>
  )
}
