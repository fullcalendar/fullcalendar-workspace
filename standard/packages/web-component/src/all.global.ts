// FullCalendar.Preact, which script-tag builds that depend on this one (like the scheduler's) read Preact
// from: Preact's core and hooks, and the few React-style helpers FullCalendar's components use
import * as Preact from './preact'
import * as PreactJSXRuntime from 'preact/jsx-runtime'
import * as FullGrid from 'fullcalendar/fullgrid/two-axis'
import * as FullGridPrint from 'fullcalendar/fullgrid/print'
import * as FullGridTree from 'fullcalendar/fullgrid/tree'
import * as ProtectedApi from 'fullcalendar/protected-api'
import * as ProtectedStyles from 'fullcalendar/protected-styles'
import * as Interaction from 'fullcalendar/interaction'
import * as DayGrid from 'fullcalendar/daygrid'
import * as TimeGrid from 'fullcalendar/timegrid'
import * as List from 'fullcalendar/list'
import * as MultiMonth from 'fullcalendar/multimonth'
import { FullCalendarElement } from './all'
import './global-types'

// this is an IIFE file

globalThis.FullCalendarElement = FullCalendarElement
customElements.define('full-calendar', FullCalendarElement)

export * from 'fullcalendar/public-api'
export {
  Preact,
  PreactJSXRuntime,
  FullCalendarElement,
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
