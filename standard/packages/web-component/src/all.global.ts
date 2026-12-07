import * as PreactCore from 'preact'
import * as PreactCompat from 'preact/compat'
import * as PreactJSXRuntime from 'preact/jsx-runtime'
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

/*
Script-tag builds that depend on this one, like the scheduler's, read Preact from here, including the
React-style APIs their components use through preact/compat (hooks, memo). So it's Preact's core plus
compat, a superset of what it was. Same as the vanilla package's global
*/
const Preact = { ...PreactCore, ...PreactCompat }

globalThis.FullCalendarElement = FullCalendarElement
customElements.define('full-calendar', FullCalendarElement)

export * from 'fullcalendar/public-api'
export {
  Preact,
  PreactJSXRuntime,
  FullCalendarElement,
  ProtectedApi,
  ProtectedStyles,
  Interaction,
  DayGrid,
  TimeGrid,
  List,
  MultiMonth,
}
