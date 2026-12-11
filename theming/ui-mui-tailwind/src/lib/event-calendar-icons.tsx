import React from 'react'
import CloseIcon from '@mui/icons-material/Close'
import type { CalendarOptions } from "@fullcalendar/react"
import { pressableIconClass } from './option-params'

export const eventCalendarIconOptions: CalendarOptions = {
  popoverCloseContent: () => (
    <CloseIcon
      // the "small" fontSize rasterizes the SVG strangely, so workaround
      sx={{ fontSize: 18, margin: '1px' }}
      className={pressableIconClass}
    />
  )
}
