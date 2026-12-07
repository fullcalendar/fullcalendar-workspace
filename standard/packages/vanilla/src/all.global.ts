import * as PreactCore from 'preact'
import * as PreactCompat from 'preact/compat'
import * as PreactJSXRuntime from 'preact/jsx-runtime'
import * as ProtectedApi from '@fullcalendar/preact/protected-api'
import * as ProtectedStyles from '@fullcalendar/preact/protected-styles'
import * as Interaction from '@fullcalendar/preact/interaction'
import * as DayGrid from '@fullcalendar/preact/daygrid'
import * as TimeGrid from '@fullcalendar/preact/timegrid'
import * as List from '@fullcalendar/preact/list'
import * as MultiMonth from '@fullcalendar/preact/multimonth'

/*
Script-tag builds that depend on this one, like the scheduler's, read Preact from here, including the
React-style APIs their components use through preact/compat (hooks, memo). So it's Preact's core plus
compat, a superset of what it was
*/
const Preact = { ...PreactCore, ...PreactCompat }

export * from '@fullcalendar/preact/public-api'
export { Calendar } from './all'
export {
  Preact,
  PreactJSXRuntime,
  ProtectedApi,
  ProtectedStyles,
  Interaction,
  DayGrid,
  TimeGrid,
  List,
  MultiMonth,
}
