import React, { type ReactNode } from 'react'
import Box from '@mui/material/Box'
import type { CalendarController, CalendarOptions } from '@fullcalendar/react'
import EventCalendarToolbar, { type EventCalendarToolbarProps } from '../lib/EventCalendarToolbar'

export interface EventCalendarFrameProps extends Pick<
  CalendarOptions,
  'direction' | 'height' | 'contentHeight' | 'borderless' | 'borderlessX' | 'borderlessTop' | 'borderlessBottom'
> {
  className?: string
  controller: CalendarController
  availableViews: string[]
  addButton?: EventCalendarToolbarProps['addButton']
  children: ReactNode
}

/*
The calendar's frame: its border and background, and the toolbar above the views, which fill the
height that's left. EventCalendarNoPlugins and SchedulerNoPlugins render their views in it
*/
export default function EventCalendarFrame({
  controller,
  availableViews,
  addButton,
  className,
  height,
  contentHeight,
  direction,
  borderless,
  borderlessX,
  borderlessTop,
  borderlessBottom,
  children,
}: EventCalendarFrameProps) {
  const hasBorderX = !(borderlessX ?? borderless)
  const hasBorderTop = !(borderlessTop ?? borderless)
  const hasBorderBottom = !(borderlessBottom ?? borderless)
  const isHeightAuto = height === 'auto' || contentHeight === 'auto'

  return (
    <Box
      dir={direction === 'rtl' ? 'rtl' : undefined}
      className={className}
      sx={(theme) => ({
        display: 'flex',
        flexDirection: 'column',
        height,
        bgcolor: 'background.paper',
        borderStyle: 'solid',
        borderColor: 'divider',
        borderLeftWidth: hasBorderX ? 1 : 0,
        borderRightWidth: hasBorderX ? 1 : 0,
        borderTopWidth: hasBorderTop ? 1 : 0,
        borderBottomWidth: hasBorderBottom ? 1 : 0,
        ...(hasBorderTop && hasBorderX && {
          borderTopLeftRadius: theme.shape.borderRadius,
          borderTopRightRadius: theme.shape.borderRadius,
        }),
        ...(hasBorderBottom && hasBorderX && {
          borderBottomLeftRadius: theme.shape.borderRadius,
          borderBottomRightRadius: theme.shape.borderRadius,
        }),
        overflow: !isHeightAuto ? 'hidden' : undefined,
      })}
    >
      <EventCalendarToolbar
        sx={{
          padding: 2,
          bgcolor: 'action.hover', // low-contrast grey
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
        controller={controller}
        availableViews={availableViews}
        addButton={addButton}
      />
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

/*
The views' height: all of the frame's that the toolbar leaves, unless the calendar sizes itself
*/
export function getViewsHeight(
  height: CalendarOptions['height'],
  contentHeight: CalendarOptions['contentHeight'],
): CalendarOptions['height'] {
  const isHeightAuto = height === 'auto' || contentHeight === 'auto'
  return isHeightAuto ? 'auto' : height !== undefined ? '100%' : contentHeight
}
