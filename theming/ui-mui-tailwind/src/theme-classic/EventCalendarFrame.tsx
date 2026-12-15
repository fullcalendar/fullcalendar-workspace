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
  borderlessBottom,
  children,
}: EventCalendarFrameProps) {
  const hasBorderX = !(borderlessX ?? borderless)
  const hasBorderBottom = !(borderlessBottom ?? borderless)
  const isHeightAuto = height === 'auto' || contentHeight === 'auto'

  return (
    <Box
      dir={direction === 'rtl' ? 'rtl' : undefined}
      className={className}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
        height,
      }}
    >
      <EventCalendarToolbar
        sx={!hasBorderX ? { px: 1.5 } : undefined}
        controller={controller}
        availableViews={availableViews}
        addButton={addButton}
      />
      <Box
        sx={(theme) => ({
          flexGrow: 1,
          minHeight: 0,
          bgcolor: 'background.paper',
          borderStyle: 'solid',
          borderColor: 'divider',
          borderLeftWidth: hasBorderX ? 1 : 0,
          borderRightWidth: hasBorderX ? 1 : 0,
          borderTopWidth: 1,
          borderBottomWidth: hasBorderBottom ? 1 : 0,
          ...(hasBorderX && !isHeightAuto && {
            borderTopLeftRadius: theme.shape.borderRadius,
            borderTopRightRadius: theme.shape.borderRadius,
          }),
          ...(hasBorderBottom && hasBorderX && !isHeightAuto && {
            borderBottomLeftRadius: theme.shape.borderRadius,
            borderBottomRightRadius: theme.shape.borderRadius,
          }),
          overflow: !isHeightAuto ? 'hidden' : undefined,
        })}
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
