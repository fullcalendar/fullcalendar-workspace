import * as PreactCore from 'preact'
import * as PreactHooks from 'preact/hooks'
import { memo, forwardRef } from 'preact/compat'
import * as PreactJSXRuntime from 'preact/jsx-runtime'
import * as ProtectedApi from '@fullcalendar/preact/protected-api'
import * as ProtectedStyles from '@fullcalendar/preact/protected-styles'
import * as Interaction from '@fullcalendar/preact/interaction'
import * as DayGrid from '@fullcalendar/preact/daygrid'
import * as TimeGrid from '@fullcalendar/preact/timegrid'
import * as List from '@fullcalendar/preact/list'
import * as MultiMonth from '@fullcalendar/preact/multimonth'

/*
Script-tag builds that depend on this one, like the scheduler's, read Preact from here: Preact's core and
hooks, and the two React-style helpers they use from preact/compat. Not all of compat, which would keep its
unused parts (Suspense, ...) from tree-shaking
*/
const Preact = { ...PreactCore, ...PreactHooks, memo, forwardRef }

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
