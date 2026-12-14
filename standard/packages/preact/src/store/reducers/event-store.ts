import { filterHash, mapHash, keepEqualValues, PARSED_ITEM_DEPTH } from '../../util/object'
import { EventDef } from '../../events/event-def'
import {
  buildEventInstanceRange, buildValidInstanceRange, EventInstance, EventInstanceHash,
  getRangeInstantStartMs, getRangeInstantEndMs,
} from '../../events/event-instance'
import { EventInput } from '../../events/event-parse'
import {
  EventStore,
  mergeEventStores,
  createEmptyEventStore,
  filterEventStoreDefs,
  excludeSubEventStore,
  parseEvents,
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
  switch (action.type) {
    case 'RECEIVE_EVENTS': // raw
      return receiveRawEvents(
        eventStore,
        eventSources[action.sourceId],
        action.fetchId,
        action.fetchRange,
        action.rawEvents,
        context,
      )

    case 'RESET_RAW_EVENTS':
      return resetRawEvents(
        eventStore,
        eventSources[action.sourceId],
        action.rawEvents,
        action.replacesAll,
        dateProfile.activeRange,
        context,
      )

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

function receiveRawEvents(
  eventStore: EventStore,
  eventSource: EventSource<any>,
  fetchId: string,
  fetchRange: DateRange | null,
  rawEvents: EventInput[],
  context: CalendarContext,
): EventStore {
  if (
    eventSource && // not already removed
    fetchId === eventSource.latestFetchId // TODO: wish this logic was always in event-sources
  ) {
    return replaceSourceEvents(eventStore, eventSource, rawEvents, false, fetchRange, context)
  }

  return eventStore
}

function resetRawEvents(
  existingEventStore: EventStore,
  eventSource: EventSource<any>,
  rawEvents: EventInput[],
  replacesAll: boolean | undefined,
  activeRange: DateRange,
  context: CalendarContext,
): EventStore {
  if (!eventSource) { // removed by an earlier action in the queue
    return existingEventStore
  }

  return replaceSourceEvents(existingEventStore, eventSource, rawEvents, replacesAll, activeRange, context)
}

/*
The source's events replaced by those parsed from `rawEvents`, fetched or given in place of an array.
An event keeps the internal ids of the source's event with the same public id, so a selection, its
element, and an EventApi object for it carry over, and keepEqualEvents keeps its objects if it didn't
change
*/
function replaceSourceEvents(
  existingEventStore: EventStore,
  eventSource: EventSource<any>,
  rawEvents: EventInput[],
  replacesAll: boolean | undefined, // the events of other sources and of none (addEvent's) too
  expandRange: DateRange | null, // for recurring events
  context: CalendarContext,
): EventStore {
  let { sourceId } = eventSource
  // the ids of the source's own events, by public id. Another source's event may share a public id
  const { defIdMap, instanceIdMap } = buildPublicIdMaps(
    filterEventStoreDefs(existingEventStore, (eventDef: EventDef) => eventDef.sourceId === sourceId),
  )

  let newEventStore = parseEvents(
    transformRawEvents(rawEvents, eventSource, context),
    eventSource,
    context,
    false,
    defIdMap,
    instanceIdMap,
  )

  if (expandRange) {
    newEventStore = expandRecurring(newEventStore, expandRange, context)
  }

  return keepEqualEvents(existingEventStore, mergeEventStores(
    replacesAll ? createEmptyEventStore() : excludeEventsBySourceId(existingEventStore, sourceId),
    newEventStore,
  ))
}

/*
The new store, but with the existing def or instance wherever the new one is equal, so the views
re-render only the events that changed. The existing store if none did. What's compared is what was
parsed, so an event changed with the API (setProp) differs from its new parse and is replaced
*/
function keepEqualEvents(existingEventStore: EventStore, eventStore: EventStore): EventStore {
  let defs = keepEqualValues(existingEventStore.defs, eventStore.defs, PARSED_ITEM_DEPTH)
  let instances = keepEqualValues(existingEventStore.instances, eventStore.instances, PARSED_ITEM_DEPTH)

  if (defs === existingEventStore.defs && instances === existingEventStore.instances) {
    return existingEventStore
  }

  return { defs, instances }
}

function transformRawEvents(rawEvents, eventSource: EventSource<any>, context: CalendarContext) {
  let calEachTransform = context.options.eventDataTransform
  let sourceEachTransform = eventSource ? eventSource.eventDataTransform : null

  if (sourceEachTransform) {
    rawEvents = transformEachRawEvent(rawEvents, sourceEachTransform)
  }

  if (calEachTransform) {
    rawEvents = transformEachRawEvent(rawEvents, calEachTransform)
  }

  return rawEvents
}

function transformEachRawEvent(rawEvents, func) {
  let refinedEvents

  if (!func) {
    refinedEvents = rawEvents
  } else {
    refinedEvents = []

    for (let rawEvent of rawEvents) {
      let refinedEvent = func(rawEvent)

      if (refinedEvent) {
        refinedEvents.push(refinedEvent)
      } else if (refinedEvent == null) {
        refinedEvents.push(rawEvent)
      } // if a different falsy value, do nothing
    }
  }

  return refinedEvents
}

function addEvent(eventStore: EventStore, subset: EventStore, expandRange: DateRange | null, context: CalendarContext): EventStore {
  if (expandRange) {
    subset = expandRecurring(subset, expandRange, context)
  }

  return mergeEventStores(eventStore, subset)
}

export function rezoneEventStoreDates(eventStore: EventStore, oldDateEnv: DateEnv, newDateEnv: DateEnv): EventStore {
  let { defs } = eventStore

  let instances = mapHash(eventStore.instances, (instance: EventInstance): EventInstance => {
    let def = defs[instance.defId]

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
  })

  return { defs, instances }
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

// ID reusing
// -------------------------------------------------------------------------------------------------

// the internal ids of the events with each public id, in the order they were made, which is the order
// they were given in. No prototype, so a public id such as `constructor` finds nothing inherited
export type EventDefIdMap = { [publicId: string]: string[] }
export type EventInstanceIdMap = { [publicId: string]: string[] }

function buildPublicIdMaps(eventStore: EventStore): {
  defIdMap: EventDefIdMap
  instanceIdMap: EventInstanceIdMap
} {
  const { defs, instances } = eventStore
  const defIdMap: EventDefIdMap = Object.create(null)
  const instanceIdMap: EventInstanceIdMap = Object.create(null)

  for (let defId in defs) {
    const def = defs[defId]
    const { publicId } = def

    if (publicId) {
      (defIdMap[publicId] ||= []).push(defId)
    }
  }

  for (let instanceId in instances) {
    const instance = instances[instanceId]
    const def = defs[instance.defId]
    const { publicId } = def

    if (publicId && !def.recurringDef) { // an occurrence's id is for that start only
      (instanceIdMap[publicId] ||= []).push(instanceId)
    }
  }

  return { defIdMap, instanceIdMap }
}
