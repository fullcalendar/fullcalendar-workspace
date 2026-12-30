import * as Preact from 'react'
import { Fragment, jsx, jsxs } from 'react/jsx-runtime'
import * as FullGrid from '@fullcalendar/react/fullgrid/two-axis'
import * as FullGridPrint from '@fullcalendar/react/fullgrid/print'
import * as FullGridTree from '@fullcalendar/react/fullgrid/tree'
import * as ProtectedApi from '@fullcalendar/react/protected-api'
import * as ProtectedStyles from '@fullcalendar/react/protected-styles'
import * as Interaction from '@fullcalendar/react/interaction'
import * as DayGrid from '@fullcalendar/react/daygrid'
import * as TimeGrid from '@fullcalendar/react/timegrid'
import * as List from '@fullcalendar/react/list'
import * as MultiMonth from '@fullcalendar/react/multimonth'

// Scheduler uses the JSX runtime, never Preact's HTML template transform.
export const PreactJSXRuntime = { Fragment, jsx, jsxs }

export * from '@fullcalendar/react/public-api'
export { Calendar } from './all'
export {
  Preact,
  FullGrid,
  FullGridPrint,
  FullGridTree,
  ProtectedApi,
  ProtectedStyles,
  Interaction,
  DayGrid,
  TimeGrid,
  List,
  MultiMonth,
}
