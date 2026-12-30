// FullCalendar.Preact, which script-tag builds that depend on this one (like the scheduler's) read Preact
// from: Preact's core and hooks, and the few React-style helpers FullCalendar's components use
import * as Preact from './preact'
import { Fragment, jsx, jsxs, jsxDEV } from 'preact/jsx-runtime'
import * as FullGrid from '@fullcalendar/preact/fullgrid/two-axis'
import * as FullGridPrint from '@fullcalendar/preact/fullgrid/print'
import * as FullGridTree from '@fullcalendar/preact/fullgrid/tree'
import * as ProtectedApi from '@fullcalendar/preact/protected-api'
import * as ProtectedStyles from '@fullcalendar/preact/protected-styles'
import * as Interaction from '@fullcalendar/preact/interaction'
import * as DayGrid from '@fullcalendar/preact/daygrid'
import * as TimeGrid from '@fullcalendar/preact/timegrid'
import * as List from '@fullcalendar/preact/list'
import * as MultiMonth from '@fullcalendar/preact/multimonth'

// Scheduler uses the JSX runtime, never Preact's HTML template transform.
export const PreactJSXRuntime = { Fragment, jsx, jsxs, jsxDEV }

export * from '@fullcalendar/preact/public-api'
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
