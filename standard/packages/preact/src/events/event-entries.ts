import { EventSource } from '../event-sources/event-source'
import { CalendarContext } from '../context/CalendarContext'
import { DateEnv } from '../datelib/env'
import { Entry, reconcileList } from '../data-sources/reconcile'
import { isArraysEqual } from '../util/array'
import { isItemEqual } from '../util/object'
import { EventStore } from './event-store'
import { EventInput, EventTuple, buildEventRefiners, parseEvent } from './event-parse'
import { rezoneEventInstance } from '../store/reducers/event-store'

/*
What an event source remembers of the events it gave: each one's input and what it was parsed into, so
that the next time only those that changed are parsed
*/

// the source with its events parsed from `rawEvents`, fetched or given in place of an array
export function parseSourceEvents(
  eventSource: EventSource<any>,
  rawEvents: EventInput[],
  mayBeEdited: boolean, // the objects themselves, in place
  eventStore: EventStore,
  context: CalendarContext,
): EventSource<any> {
  let parseInputs = getParseInputs(eventSource, context)
  let refiners = buildEventRefiners(context)
  let { raws, inputs } = transformEvents(rawEvents, [
    eventSource.eventDataTransform,
    context.options.eventDataTransform,
  ])

  let entries = reconcileList(
    getCurrentEntries(eventSource, eventStore),
    raws,
    inputs,
    (input, id) => parseEvent(input, eventSource, context, false, refiners, id),
    mayBeEdited,
    !isArraysEqual(parseInputs, eventSource.parseInputs),
    raws !== inputs,
  )

  // the def and instance in the store where the new one is equal, so the views re-render only what
  // changed: '10:00' and '10:00:00' are the same time, or the app may have saved what the API changed
  for (let entry of entries) {
    if (entry.item) {
      let { def, instance } = entry.item
      let storeDef = eventStore.defs[entry.id]
      let storeInstance = eventStore.instances[entry.id]

      entry.item = {
        def: isItemEqual(storeDef, def) ? storeDef : def,
        instance: isItemEqual(storeInstance, instance) ? storeInstance : instance,
      }
    }
  }

  return { ...eventSource, parseInputs, entries }
}

// what parsing an event depends on besides the event
function getParseInputs(eventSource: EventSource<any>, context: CalendarContext): unknown[] {
  let { pluginHooks, options, dateEnv } = context

  return [
    ...getContextParseInputs(context),
    eventSource.defaultAllDay,
    // without a transform, the same object is the same input. With one, or before, it isn't
    Boolean(eventSource.eventDataTransform || options.eventDataTransform),
    // fetched events are read in the zone the fetch asked for. Those given directly stay at the moment
    // they were first read as
    pluginHooks.eventSourceDefs[eventSource.sourceDefId].ignoreRange ? null : dateEnv.zone,
  ]
}

// what parsing an event, or business hours, depends on in the calendar, besides its time zone
export function getContextParseInputs({ pluginHooks, options, dateEnv }: CalendarContext): unknown[] {
  return [
    pluginHooks,
    options.defaultAllDay,
    options.defaultTimedEventDuration,
    options.defaultAllDayEventDuration,
    options.forceEventDuration,
    dateEnv.weekDow, // for an rrule without a WKST
  ]
}

/*
The source's entries in the order they were given, without those the API removed, and with the `id` it
may have changed. Then one for each event it added to the source (addEvent)
*/
function getCurrentEntries(eventSource: EventSource<any>, eventStore: EventStore): Entry<EventTuple>[] {
  let { defs } = eventStore
  let currentEntries: Entry<EventTuple>[] = []
  let givenIds = new Set<string>()

  for (let entry of eventSource.entries) {
    let def = defs[entry.id]
    givenIds.add(entry.id)

    if (def) {
      currentEntries.push({ ...entry, publicId: def.publicId })
    } else if (!entry.item) { // invalid
      currentEntries.push(entry)
    }
  }

  for (let id in defs) {
    if (defs[id].sourceId === eventSource.sourceId && !givenIds.has(id)) {
      currentEntries.push({ id, publicId: defs[id].publicId })
    }
  }

  return currentEntries
}

// `raws` are the same array as `inputs` if there's no transform
function transformEvents(
  rawEvents: EventInput[],
  transforms: (((input: EventInput) => EventInput) | undefined | null)[],
): { raws: EventInput[], inputs: EventInput[] } {
  transforms = transforms.filter(Boolean)

  if (!transforms.length) {
    return { raws: rawEvents, inputs: rawEvents }
  }

  let raws: EventInput[] = []
  let inputs: EventInput[] = []

  for (let raw of rawEvents) {
    let input = raw

    for (let transform of transforms) {
      if (input) {
        input = transform(input) ?? input // nothing returned? the event itself
      }
    }

    if (input) { // a transform can return false, to leave the event out
      raws.push(raw)
      inputs.push(input)
    }
  }

  return { raws, inputs }
}

// TODO: remove once an instance holds moments, not readings
export function rezoneSourceEvents(eventSource: EventSource<any>, oldDateEnv: DateEnv, newDateEnv: DateEnv): EventSource<any> {
  return {
    ...eventSource,
    entries: eventSource.entries.map((entry) => (
      entry.item && entry.item.instance
        ? {
          ...entry,
          item: {
            ...entry.item,
            instance: rezoneEventInstance(entry.item.instance, entry.item.def, oldDateEnv, newDateEnv),
          },
        }
        : entry
    )),
  }
}
