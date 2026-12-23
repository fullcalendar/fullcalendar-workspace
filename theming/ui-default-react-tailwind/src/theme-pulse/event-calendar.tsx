import React from 'react'
import { joinFuncishClassNames, mergeViewOptionsMap } from '@fullcalendar/react/protected-api'
import FullCalendar from '@fullcalendar/react'
import { defaultUiEventCalendarOptions, params } from '@fullcalendar/theme-pulse-tailwind/ui-default-options-event-calendar'
import { createSlots } from '@fullcalendar/theme-pulse-tailwind/slots'
import { eventCalendarAvailableViews, eventCalendarPlugins } from '@fullcalendar/theme-common/event-calendar'
import { EventCalendarProps } from '../lib/event-calendar-props'

const {
  className: defaultClassName,
  buttons: defaultButtons,
  ...restOptionDefaults
} = defaultUiEventCalendarOptions.optionDefaults

const slots = createSlots(params)

export function EventCalendar({
  availableViews = eventCalendarAvailableViews,
  addButton,
  plugins: userPlugins = [],
  className: userClassName,
  buttons: userButtons,
  views: userViews,
  ...restOptions
}: EventCalendarProps) {
  return (
    <FullCalendar
      initialView={availableViews[0]}
      className={joinFuncishClassNames(defaultClassName, userClassName, 'className')}
      plugins={[...eventCalendarPlugins, ...userPlugins]}

      /* Toolbar
      ------------------------------------------------------------------------------------------- */

      headerToolbar={{
        start: (addButton ? 'add ' : '') + 'prev,today,next',
        center: 'title',
        end: availableViews.join(','),
      }}
      // footerToolbar={{
      //   start: (addButton ? 'add ' : '') + 'prev,today,next',
      //   center: 'title',
      //   end: availableViews.join(','),
      // }}
      buttons={{
        ...defaultButtons,
        ...userButtons,
        add: {
          isPrimary: true,
          ...addButton,
        },
      }}

      /* View-Specific Options
      ------------------------------------------------------------------------------------------- */

      views={mergeViewOptionsMap(
        defaultUiEventCalendarOptions.views || {},
        userViews || {},
      )}

      // spreads
      {...restOptionDefaults}
      {...slots}
      {...restOptions}
    />
  )
}
