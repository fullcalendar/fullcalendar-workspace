import React from 'react'
import { useCalendarController } from '@fullcalendar/react'
import EventCalendarFrame, { getViewsHeight } from './EventCalendarFrame'
import SchedulerViews from './SchedulerViews'
import type { EventCalendarNoPluginsProps } from './EventCalendarNoPlugins'

export interface SchedulerNoPluginsProps extends EventCalendarNoPluginsProps {}

/*
The scheduler in the theme's frame and toolbar, with only the plugins passed in `plugins`.
`availableViews` are the toolbar's view buttons, and the first is the initial view
*/
export default function SchedulerNoPlugins({
  availableViews,
  addButton,
  className,
  height,
  contentHeight,
  direction,
  ...restOptions
}: SchedulerNoPluginsProps) {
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
      <SchedulerViews
        height={getViewsHeight(height, contentHeight)}
        initialView={availableViews[0]}
        borderless
        controller={controller}
        {...restOptions}
      />
    </EventCalendarFrame>
  )
}
