import { DateSpan } from '../events/date-span'
import { EventDef } from '../events/event-def'
import { getEventDates } from '../events/event-instance'
import { dateValueRangesIntersect, toPlainRange } from '../datelib/date-value'
import { rangeContainsRange } from '../datelib/date-range'
import { EventImpl, getEventApi } from '../api/EventImpl'
import { compileEventUis } from '../event-segs/event-ranges'
import { excludeInstances } from '../store/reducers/event-store'
import { EventInteractionState } from '../interactions/event-interaction-state'
import { EventUi, EventUiBases } from '../events/event-ui'
import { EventStore } from '../events/event-store'
import { CalendarData } from '../store/data-types'
import { Dictionary, mapHash } from '../util/object'
import { CalendarContext } from '../context/CalendarContext'
import { buildDateSpanApiWithContext } from '../interactions/date-callbacks'
import { allConstraintsPass } from './constraint'
import { DateProfile } from '../date-profile/DateProfileGenerator'
import { adjustActiveRange } from '../date-profile/steps'

// Extend validRange's own edges. A moved event can span more than the visible page.
function validRangeFor(profile: DateProfile, allDay: boolean, context: CalendarContext) {
  return allDay ? profile.validRange : adjustActiveRange(context.getCurrentData().dateProfileGenerator, profile.validRange)
}

// high-level segmenting-aware tester functions
// ------------------------------------------------------------------------------------------------------------------------

export function isInteractionValid(
  interaction: EventInteractionState,
  dateProfile: DateProfile,
  context: CalendarContext,
) {
  let { defs, instances } = interaction.mutatedEvents
  for (let instanceId in instances) {
    let instance = instances[instanceId]
    let dates = getEventDates(defs[instance.defId], instance)

    if (!rangeContainsRange(validRangeFor(dateProfile, dates.kind === 'plain', context), toPlainRange(dates, context.dateEnv.zone))) {
      return false
    }
  }
  return isChangeValid(null, interaction, context)
}

export function isDateSelectionValid(
  dateSelection: DateSpan,
  dateProfile: DateProfile,
  context: CalendarContext,
) {
  if (!rangeContainsRange(validRangeFor(dateProfile, dateSelection.allDay, context), toPlainRange(dateSelection, context.dateEnv.zone))) {
    return false
  }
  return isChangeValid(dateSelection, null, context)
}

/*
Where a proposed change is checked: the events it could collide with, and the settings and business
hours that apply there. Without resources, the calendar is the one scope. With them, each resource the
change is in is one
*/
export interface ValidationScope {
  eventStore: EventStore
  overlapStore?: EventStore // unassigned proposals can overlap any resource
  permitsOverlap?: (subject: EventDef, other: EventDef) => boolean
  eventUiBases: EventUiBases
  businessHours: EventStore
  spanProps?: Dictionary // added to the span that `allow` functions get: `{ resourceId }`
  refineUi?: (ui: EventUi) => EventUi // premium: a constraint to events of another resource can't pass
}

// a change's part in one scope. One of the two is set
export interface ScopedChange {
  scope: ValidationScope
  dateSelection: DateSpan | null
  interaction: EventInteractionState | null // a drag, a resize, or a drop from outside
}

/*
The plugin hook, in place of `isPropsValid`. Checks the change in each of its scopes, by calling
`isValidInScope`, and stops at the first that refuses. The order it calls in is the order the app's
`allow` and overlap functions are called in
*/
export type ValidationScoper = (
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
  isValidInScope: (change: ScopedChange) => boolean,
) => boolean

function isChangeValid(
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  context: CalendarContext,
): boolean {
  let data = context.getCurrentData()
  let { validationScoper } = context.pluginHooks
  const isValidInScope = ({ interaction, scope, dateSelection }: ScopedChange) => interaction
    ? isInteractionValidInScope(interaction, scope, context)
    : isDateSelectionValidInScope(dateSelection, scope, context)

  return validationScoper
    ? validationScoper(dateSelection, interaction, data, isValidInScope)
    : isValidInScope({ scope: data, dateSelection, interaction }) // the calendar's data has a scope's three fields
}

function isInteractionValidInScope(interaction: EventInteractionState, scope: ValidationScope, context: CalendarContext): boolean {
  const { spanProps, refineUi } = scope
  const currentState = context.getCurrentData()

  let subjectEventStore = interaction.mutatedEvents
  let subjectDefs = subjectEventStore.defs
  let subjectInstances = subjectEventStore.instances
  let subjectConfigs = compileEventUis(
    subjectDefs,
    interaction.isEvent ?
      scope.eventUiBases :
      { base: currentState.selectionConfig, bySource: {} }, // if not a real event, validate as a selection, without the section's UI
  )

  if (refineUi) {
    subjectConfigs = mapHash(subjectConfigs, refineUi)
  }

  // exclude the subject events. TODO: exclude defs too?
  let otherEventStore = excludeInstances(scope.eventStore, interaction.affectedEvents.instances)

  const { defs: otherDefs, instances: otherInstances } = scope.overlapStore
    ? excludeInstances(scope.overlapStore, interaction.affectedEvents.instances)
    : otherEventStore
  const permitsOverlap = interaction.isEvent && scope.permitsOverlap
  const otherConfigs = !permitsOverlap && compileEventUis(otherDefs, scope.eventUiBases)

  for (let subjectInstanceId in subjectInstances) {
    let subjectInstance = subjectInstances[subjectInstanceId]
    let subjectConfig = subjectConfigs[subjectInstance.defId]
    let subjectDef = subjectDefs[subjectInstance.defId]
    let subjectDates = getEventDates(subjectDef, subjectInstance)

    // constraint
    if (!allConstraintsPass(subjectConfig.constraints, subjectDates, otherEventStore, scope.businessHours, context)) {
      return false
    }

    // overlap

    let { eventOverlap } = context.options
    let eventOverlapFunc = typeof eventOverlap === 'function' ? eventOverlap : null

    for (let otherInstanceId in otherInstances) {
      let otherInstance = otherInstances[otherInstanceId]
      let otherDates = getEventDates(otherDefs[otherInstance.defId], otherInstance)

      // intersect! evaluate
      if (dateValueRangesIntersect(subjectDates, otherDates, context.dateEnv.zone)) {
        if (permitsOverlap
          ? !permitsOverlap(subjectDef, otherDefs[otherInstance.defId])
          : subjectConfig.overlap === false || (interaction.isEvent && otherConfigs[otherInstance.defId].overlap === false)
        ) {
          return false
        }

        if (eventOverlapFunc && !eventOverlapFunc(
          getEventApi(context, otherDefs[otherInstance.defId], otherInstance), // still event
          new EventImpl(context, subjectDef, subjectInstance), // moving event
        )) {
          return false
        }
      }
    }

    // allow (a function)

    let calendarEventStore = currentState.eventStore // need global-to-calendar, not local to component (splittable)state

    for (let subjectAllow of subjectConfig.allows) {
      let subjectDateSpan: DateSpan = {
        ...spanProps,
        ...subjectDates,
        allDay: subjectDef.allDay,
      }

      let origDef = calendarEventStore.defs[subjectDef.defId]
      let origInstance = calendarEventStore.instances[subjectInstanceId]
      let eventApi

      if (origDef) { // was previously in the calendar
        eventApi = getEventApi(context, origDef, origInstance)
      } else { // was an external event
        eventApi = new EventImpl(context, subjectDef) // no instance, because had no dates
      }

      if (!subjectAllow(
        buildDateSpanApiWithContext(subjectDateSpan, context),
        eventApi,
      )) {
        return false
      }
    }
  }

  return true
}

// Date Selection Validation
// ------------------------------------------------------------------------------------------------------------------------

function isDateSelectionValidInScope(selection: DateSpan, scope: ValidationScope, context: CalendarContext): boolean {
  const { spanProps, refineUi } = scope
  let relevantEventStore = scope.eventStore
  const { defs: relevantDefs, instances: relevantInstances } = scope.overlapStore || relevantEventStore

  let { selectionConfig } = context.getCurrentData()

  if (refineUi) {
    selectionConfig = refineUi(selectionConfig)
  }

  // constraint
  if (!allConstraintsPass(selectionConfig.constraints, selection, relevantEventStore, scope.businessHours, context)) {
    return false
  }

  // overlap

  let { selectOverlap } = context.options
  let selectOverlapFunc = typeof selectOverlap === 'function' ? selectOverlap : null

  for (let relevantInstanceId in relevantInstances) {
    let relevantInstance = relevantInstances[relevantInstanceId]
    let relevantDates = getEventDates(relevantDefs[relevantInstance.defId], relevantInstance)

    // intersect! evaluate
    if (dateValueRangesIntersect(selection, relevantDates, context.dateEnv.zone)) {
      if (selectionConfig.overlap === false) {
        return false
      }

      if (selectOverlapFunc && !selectOverlapFunc(
        getEventApi(context, relevantDefs[relevantInstance.defId], relevantInstance),
        null,
      )) {
        return false
      }
    }
  }

  // allow (a function)
  for (let selectionAllow of selectionConfig.allows) {
    let fullDateSpan = { ...spanProps, ...selection }

    if (!selectionAllow(
      buildDateSpanApiWithContext(fullDateSpan, context),
      null,
    )) {
      return false
    }
  }

  return true
}
