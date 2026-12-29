import { filterHash, mapHash, keepEqualValues, isItemEqual } from '../../util/object'
import { EventDef } from '../../events/event-def'
import { EventInstance, EventInstanceHash } from '../../events/event-instance'
import { applyMutationToEventInstance } from '../../events/event-mutation'
import {
  EventStore,
  mergeEventStores,
  createEmptyEventStore,
  filterEventStoreDefs,
  excludeSubEventStore,
  eventTupleToStore,
} from '../../events/event-store'
import { Action } from '../actions'
import { EventSourceHash, EventSource } from '../../event-sources/event-source'
import { DateRange } from '../../datelib/date-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { CalendarContext } from '../../context/CalendarContext'
import { expandRecurring } from '../../events/recurring-event'

export function reduceEventStore(
  eventStore: EventStore,
  action: Action,
  eventSources: EventSourceHash,
  dateProfile: DateProfile,
  context: CalendarContext,
): EventStore {
  // the source the action is about, with its new entries. Undefined if an earlier action removed it
  let eventSource = 'sourceId' in action ? eventSources[action.sourceId] : undefined

  switch (action.type) {
    case 'IDLE':
      // an option moved the dates, which isn't navigation: the new days get their occurrences, and those in
      // the store stay as they are, a moved one too, also outside the dates now
      if (action.datesMoved && dateProfile) {
        return expandRecurring(eventStore, { kind: 'plain', range: dateProfile.activeRange }, context, 'all')
      }
      return eventStore

    case 'RECEIVE_EVENTS':
      return eventSource && eventSource.latestFetchId === action.fetchId
        ? replaceSourceEvents(eventStore, eventSource, false, dateProfile.activeRange, context)
        : eventStore

    case 'RESET_EVENT_SOURCE':
      return eventSource
        ? replaceSourceEvents(eventStore, eventSource, action.replacesAll, dateProfile.activeRange, context)
        : eventStore

    case 'ADD_EVENTS': // already parsed, but not expanded
      return addEvent(
        eventStore,
        action.eventStore, // new ones
        dateProfile ? dateProfile.activeRange : null,
        context,
      )

    case 'MERGE_EVENTS': // already parsed and expanded
      return mergeEventStores(
        switchOccurrences(eventStore, action.eventStore, dateProfile, context),
        action.eventStore,
      )

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      if (dateProfile) {
        return expandRecurring(eventStore, { kind: 'plain', range: dateProfile.activeRange }, context)
      }
      return eventStore

    case 'REMOVE_EVENTS':
      return excludeSubEventStore(eventStore, action.eventStore)

    case 'REMOVE_EVENT_SOURCE':
      return excludeEventsBySourceId(eventStore, action.sourceId)

    case 'REMOVE_ALL_EVENT_SOURCES':
      return filterEventStoreDefs(eventStore, (eventDef: EventDef) => (
        !eventDef.sourceId // only keep events with no source id
      ))

    case 'REMOVE_ALL_EVENTS':
      return createEmptyEventStore()

    default:
      return eventStore
  }
}

/*
The source's events replaced by its entries, which were just parsed. An event keeps its internal ids, so
a selection, its element, and an EventApi object for it carry over. A change made with the API is undone:
the entry's item is what the app gave
*/
function replaceSourceEvents(
  existingEventStore: EventStore,
  eventSource: EventSource<any>,
  replacesAll: boolean | undefined, // the events of other sources and of none (addEvent's) too
  expandRange: DateRange | null, // for recurring events
  context: CalendarContext,
): EventStore {
  let newEventStore = createEmptyEventStore()

  for (let { item } of eventSource.entries) {
    if (item) {
      eventTupleToStore(item, newEventStore)
    }
  }

  if (expandRange) {
    newEventStore = expandRecurring(newEventStore, { kind: 'plain', range: expandRange }, context)
  }

  newEventStore = mergeEventStores(
    replacesAll ? createEmptyEventStore() : excludeEventsBySourceId(existingEventStore, eventSource.sourceId),
    newEventStore,
  )

  // the existing hashes, and instances, where nothing changed, so the views re-render only what did.
  // A def that didn't is the same object already
  let defs = keepEqualValues(existingEventStore.defs, newEventStore.defs)
  let instances = keepEqualValues(existingEventStore.instances, newEventStore.instances, isItemEqual)

  return defs === existingEventStore.defs && instances === existingEventStore.instances
    ? existingEventStore
    : { defs, instances }
}

/*
A recurring event's occurrences share a def, so when a change to one makes it all-day, or timed, the others
in the store change too. Those that become timed get the times their rule says, and the view may then have
more of them: one can start the night before it
*/
function switchOccurrences(
  eventStore: EventStore,
  subset: EventStore,
  dateProfile: DateProfile,
  context: CalendarContext,
): EventStore {
  let { defs, instances } = eventStore
  let timedDefs = filterHash(subset.defs, ({ defId, allDay }) => !allDay && defs[defId] && defs[defId].allDay)
  let { instances: timedInstances } = expandRecurring(
    { defs: timedDefs, instances: {} }, { kind: 'plain', range: dateProfile.activeRange }, context,
  )

  return {
    defs,
    instances: {
      ...mapHash(instances, (instance) => {
        let def = defs[instance.defId]
        let newDef = subset.defs[instance.defId] || def

        return Boolean(newDef.allDay) !== Boolean(def.allDay)
          ? applyMutationToEventInstance(instance, def, newDef, null, { standardProps: { hasEnd: newDef.hasEnd } }, context)
          : instance
      }),
      ...timedInstances,
    },
  }
}

function addEvent(eventStore: EventStore, subset: EventStore, expandRange: DateRange | null, context: CalendarContext): EventStore {
  if (expandRange) {
    // an event that's added again after it was removed keeps its edits
    subset = expandRecurring(subset, { kind: 'plain', range: expandRange }, context, true)
  }

  return mergeEventStores(eventStore, subset)
}

function excludeEventsBySourceId(eventStore: EventStore, sourceId: string) {
  return filterEventStoreDefs(eventStore, (eventDef: EventDef) => eventDef.sourceId !== sourceId)
}

// QUESTION: why not just return instances? do a general object-property-exclusion util
export function excludeInstances(eventStore: EventStore, removals: EventInstanceHash): EventStore {
  return {
    defs: eventStore.defs,
    instances: filterHash(eventStore.instances, (instance: EventInstance) => !removals[instance.instanceId]),
  }
}
