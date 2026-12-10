import { RawOptionsFromRefiners, RefinedOptionsFromRefiners } from '@fullcalendar/core/protected-api'
import { Constraint, AllowFunc, normalizeConstraint } from '../validation/constraint'
import { joinClassNames } from '../util/html'
import { CalendarContext } from '../context/CalendarContext'
import { identity, Identity } from '../options/refine'
import { refineClassName } from '../render-hook/render-hook-types'
import type { EventDef } from './event-def'

// TODO: better called "EventSettings" or "EventConfig"
// TODO: move this file into structs
// TODO: separate constraint/overlap/allow, because selection uses only that, not other props

export const EVENT_UI_REFINERS = {
  display: String,
  editable: Boolean,
  startEditable: Boolean,
  durationEditable: Boolean,
  constraint: identity as Identity<any>, // Identity<ConstraintInput>, // circular reference. ts dies. event->constraint->event
  overlap: identity as Identity<boolean>,
  allow: identity as Identity<AllowFunc>,
  class: refineClassName,
  className: refineClassName,
  color: String,
  contrastColor: String,
}

const EMPTY_EVENT_UI: EventUi = {
  display: null,
  startEditable: null,
  durationEditable: null,
  constraints: [],
  overlap: null,
  allows: [],
  color: '',
  contrastColor: '',
  className: '',
}

type BuiltInEventUiRefiners = typeof EVENT_UI_REFINERS

interface EventUiRefiners extends BuiltInEventUiRefiners {
  // to prevent circular reference (and give is the option for ambient modification for later)
}

export type EventUiInput = RawOptionsFromRefiners<Required<EventUiRefiners>> // Required hack
export type EventUiRefined = RefinedOptionsFromRefiners<Required<EventUiRefiners>> // Required hack

export interface EventUi {
  display: string | null
  startEditable: boolean | null
  durationEditable: boolean | null
  constraints: Constraint[]
  overlap: boolean | null
  allows: AllowFunc[] // crappy name to indicate plural
  color: string
  contrastColor: string
  className: string
}

export type EventUiHash = { [id: string]: EventUi }

/*
The layers an event's UI is compiled from, below the event's own (see compileEventUi).
A view's sections share one, except for what a section adds as sectionUi.
*/
export interface EventUiBases {
  base: EventUi // calendar-wide, from options
  bySource: EventUiHash // by sourceId. An event without a source has no entry
  sectionUi?: EventUi // what a section adds, such as a resource's UI in a resource view
  // A plugin's per-event layer, added by a view-props transformer. Never put in calendar state, which
  // validation reads, or it would apply alongside the sectionUi that validation's own splitting adds
  getExtraUi?: (eventDef: EventDef) => EventUi | undefined
}

export function createEventUi(refined: EventUiRefined, context: CalendarContext): EventUi {
  let constraint = normalizeConstraint(refined.constraint, context)

  return {
    display: refined.display || null,
    startEditable: refined.startEditable != null ? refined.startEditable : refined.editable,
    durationEditable: refined.durationEditable != null ? refined.durationEditable : refined.editable,
    constraints: constraint != null ? [constraint] : [],
    overlap: refined.overlap != null ? refined.overlap : null,
    allows: refined.allow != null ? [refined.allow] : [],
    color: refined.color || '',
    contrastColor: refined.contrastColor || '',
    className: (refined.class ?? refined.className) || '',
  }
}

// TODO: prevent against problems with <2 args!
export function combineEventUis(uis: EventUi[]): EventUi {
  return uis.reduce(combineTwoEventUis, EMPTY_EVENT_UI)
}

function combineTwoEventUis(item0: EventUi, item1: EventUi): EventUi { // hash1 has higher precedence
  return {
    display: item1.display != null ? item1.display : item0.display,
    startEditable: item1.startEditable != null ? item1.startEditable : item0.startEditable,
    durationEditable: item1.durationEditable != null ? item1.durationEditable : item0.durationEditable,
    constraints: item0.constraints.concat(item1.constraints),
    overlap: typeof item1.overlap === 'boolean' ? item1.overlap : item0.overlap,
    allows: item0.allows.concat(item1.allows),
    color: item1.color || item0.color,
    contrastColor: item1.contrastColor || item0.contrastColor,
    className: joinClassNames(item0.className, item1.className),
  }
}

export const EMPTY_EVENT_UI_BASES: EventUiBases = { base: EMPTY_EVENT_UI, bySource: {} }

/*
A section's bases are its parent's, plus the section's own UI, such as a resource's. Sections can nest,
like a resource time grid's resources and its all-day and timed areas, so the section UIs combine.
Used by premium's ResourceSplitter and by the day table's per-key caches
*/
export function buildSectionEventUiBases(eventUiBases: EventUiBases, sectionUi: EventUi | undefined): EventUiBases {
  if (!sectionUi) {
    return eventUiBases
  }

  return {
    ...eventUiBases,
    sectionUi: eventUiBases.sectionUi
      ? combineEventUis([eventUiBases.sectionUi, sectionUi])
      : sectionUi,
  }
}
