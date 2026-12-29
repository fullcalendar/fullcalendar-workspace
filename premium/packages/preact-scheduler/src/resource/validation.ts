import {
  DateSpan, Constraint, CalendarData, EventInteractionState, ScopedChange, buildSectionEventUiBases, compileEventUi, EventDef,
} from '@fullcalendar/preact/protected-api'
import { Resource } from './resource'
import { splitEventStoreByResource, getDefResourceKeys, EMPTY_EVENT_STORE } from './membership'

export function isChangeValidInResources(
  dateSelection: DateSpan | null,
  interaction: EventInteractionState | null,
  data: CalendarData,
  isValidInScope: (change: ScopedChange) => boolean,
): boolean {
  let { resourceStore } = data
  let keys = new Set<string>() // the resources the change is in. '' is none

  if (dateSelection) {
    keys.add(dateSelection.resourceId || '')
  }

  if (interaction) {
    for (let defId in interaction.mutatedEvents.defs) {
      for (let key of getDefResourceKeys(interaction.mutatedEvents.defs[defId])) {
        keys.add(key)
      }
    }
  }

  // split once, for those resources only. An event in no resource is in each of them, and so is
  // one whose resource ids include ''
  let eventStores = splitEventStoreByResource(data.eventStore, keys, true)
  let mutatedStores = interaction && splitEventStoreByResource(interaction.mutatedEvents)

  // An unassigned event shares each of the other event's rooms. Apply that room's
  // defaults to both sides, but only ask the calendar's overlap callback once per pair.
  function permitsOverlap(subject: EventDef, other: EventDef): boolean {
    return getDefResourceKeys(other).every((key) => {
      const bases = buildSectionEventUiBases(data.eventUiBases, resourceStore[key]?.ui)
      return compileEventUi(subject, bases).overlap !== false && compileEventUi(other, bases).overlap !== false
    })
  }

  function isValidIn(key: string, resource: Resource | undefined): boolean {
    return isValidInScope({
      scope: {
        // in the store's order, which is the order overlap functions are asked in
        eventStore: eventStores[key] || EMPTY_EVENT_STORE,
        overlapStore: key ? undefined : data.eventStore,
        permitsOverlap: key ? undefined : permitsOverlap,
        eventUiBases: buildSectionEventUiBases(data.eventUiBases, resource && resource.ui),
        businessHours: (resource && resource.businessHours) || data.businessHours,
        spanProps: resource ? { resourceId: key } : undefined,
        refineUi: (ui) => ({ ...ui, constraints: filterConstraints(key, ui.constraints) }),
      },
      dateSelection,
      interaction: interaction && {
        affectedEvents: interaction.affectedEvents,
        mutatedEvents: mutatedStores[key] || EMPTY_EVENT_STORE,
        isEvent: interaction.isEvent,
      },
    })
  }

  /*
  No resource and the loaded resources, in the order validation has always visited them, which the
  app's callbacks see: an object's key order, so ids that look like whole numbers go first
  */
  for (let key in { '': null, ...resourceStore }) {
    if (keys.delete(key) && !isValidIn(key, resourceStore[key])) {
      return false
    }
  }

  // Proposed event assignments can predate their resources. A selection whose
  // resource disappeared has no remaining target.
  if (interaction) {
    for (const key of keys) {
      if (!isValidIn(key, undefined)) {
        return false
      }
    }
  }
  return true
}

function filterConstraints(resourceId: string, constraints: Constraint[]) {
  return constraints.map((constraint) => {
    if (Array.isArray(constraint)) { // events
      // if any of the events define constraints to resources that are NOT this resource,
      // then this resource is unconditionally prohibited, which is what a `false` value does.
      for (let { def } of constraint) {
        if (def.resourceIds.length && def.resourceIds.indexOf(resourceId) === -1) { // TODO: use a hash?!!! (for other reasons too)
          return false
        }
      }
    }

    return constraint
  })
}
