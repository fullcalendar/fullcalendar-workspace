import * as PreactCore from 'preact'
import * as PreactHooks from 'preact/hooks'
import { memo, forwardRef } from 'preact/compat'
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
Script-tag builds that depend on this one, like the scheduler's, read Preact from here: Preact's core and
hooks, and the two React-style helpers they use from preact/compat. Not all of compat, which would keep its
unused parts (Suspense, ...) from tree-shaking
*/
const Preact = { ...PreactCore, ...PreactHooks, memo, forwardRef }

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
