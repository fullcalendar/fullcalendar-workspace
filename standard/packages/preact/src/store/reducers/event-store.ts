import { filterHash, mapHash, keepEqualValues, PARSED_ITEM_DEPTH } from '../../util/object'
import { EventDef } from '../../events/event-def'
import {
  buildEventInstanceRange, buildValidInstanceRange, EventInstance, EventInstanceHash,
  getRangeInstantStartMs, getRangeInstantEndMs,
} from '../../events/event-instance'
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
import { DateEnv } from '../../datelib/env'
import { addMs } from '../../datelib/marker'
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
    case 'RECEIVE_EVENTS':
      return eventSource && eventSource.latestFetchId === action.fetchId
        ? replaceSourceEvents(eventStore, eventSource, false, action.fetchRange, context)
        : eventStore

    case 'RESET_RAW_EVENTS':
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

    case 'RESET_EVENTS':
      return action.eventStore

    case 'MERGE_EVENTS': // already parsed and expanded
      return mergeEventStores(eventStore, action.eventStore)

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      if (dateProfile) {
        return expandRecurring(eventStore, dateProfile.activeRange, context)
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
    newEventStore = expandRecurring(newEventStore, expandRange, context)
  }

  newEventStore = mergeEventStores(
    replacesAll ? createEmptyEventStore() : excludeEventsBySourceId(existingEventStore, eventSource.sourceId),
    newEventStore,
  )

  // the existing hashes, and instances, where nothing changed, so the views re-render only what did.
  // A def that didn't is the same object already
  let defs = keepEqualValues(existingEventStore.defs, newEventStore.defs, Infinity)
  let instances = keepEqualValues(existingEventStore.instances, newEventStore.instances, PARSED_ITEM_DEPTH)

  return defs === existingEventStore.defs && instances === existingEventStore.instances
    ? existingEventStore
    : { defs, instances }
}

function addEvent(eventStore: EventStore, subset: EventStore, expandRange: DateRange | null, context: CalendarContext): EventStore {
  if (expandRange) {
    subset = expandRecurring(subset, expandRange, context)
  }

  return mergeEventStores(eventStore, subset)
}

export function rezoneEventStoreDates(eventStore: EventStore, oldDateEnv: DateEnv, newDateEnv: DateEnv): EventStore {
  let { defs } = eventStore

  return {
    defs,
    instances: mapHash(eventStore.instances, (instance: EventInstance) => (
      rezoneEventInstance(instance, defs[instance.defId], oldDateEnv, newDateEnv)
    )),
  }
}

export function rezoneEventInstance(
  instance: EventInstance,
  def: EventDef,
  oldDateEnv: DateEnv,
  newDateEnv: DateEnv,
): EventInstance {
  if (def.allDay) {
    return instance // isn't dependent on timezone
  }

  // markers are zone-dependent, instants are not. recompute markers FROM the exact
  // instants when present (correctly re-resolves DST-fold identity in the new zone).
  // buildValidInstanceRange re-expresses ranges the new zone's fold civilly compresses
  let { instantStartMs, instantEndMs } = instance.range
  let start = instantStartMs != null ?
    newDateEnv.timestampToMarker(instantStartMs) :
    newDateEnv.createMarker(oldDateEnv.toDate(instance.range.start))
  let end = instantEndMs != null ?
    newDateEnv.timestampToMarker(instantEndMs) :
    newDateEnv.createMarker(oldDateEnv.toDate(instance.range.end))

  return {
    ...instance,
    range: buildValidInstanceRange(
      { marker: start, instantMs: instantStartMs },
      { marker: end, instantMs: instantEndMs },
      newDateEnv,
    ) ?? buildEventInstanceRange(
      // mixed exact/civil edges whose real order degenerated in the new zone (rare):
      // keep the exact start, apply the old real duration civilly
      start,
      addMs(start, getRangeInstantEndMs(instance.range, oldDateEnv) - getRangeInstantStartMs(instance.range, oldDateEnv)),
      instantStartMs,
    ),
  }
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
