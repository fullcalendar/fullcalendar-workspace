import { EventSource } from '../event-sources/event-source'
import { CalendarContext } from '../context/CalendarContext'
import { Entry, reconcileList } from '../data-sources/reconcile'
import { isArraysEqual } from '../util/array'
import { isItemEqual } from '../util/object'
import { EventStore } from './event-store'
import { EventOrigin } from './event-time-zone'
import { EventInput, EventInputTransformer, EventTuple, buildEventRefiners, parseEvent } from './event-parse'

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
  let origin: EventOrigin = isSourceFetched(eventSource, context) ? 'fetched' : 'given'
  let { raws, inputs } = transformEvents(rawEvents, [
    eventSource.eventDataTransform,
    context.options.eventDataTransform,
  ])

  let entries = reconcileList(
    getCurrentEntries(eventSource, eventStore),
    raws,
    inputs,
    (input, id) => parseEvent(input, eventSource, context, refiners, id, origin),
    mayBeEdited,
    !isArraysEqual(parseInputs, eventSource.parseInputs),
    raws !== inputs,
  )

  // the def and instance in the store where the new one is equal, so the views re-render only what
  // changed: the app may have saved what the API changed
  for (let entry of entries) {
    if (entry.item) {
      let { def, instance } = entry.item
      let storeDef = eventStore.defs[entry.id]
      let storeInstance = eventStore.instances[entry.id]

      if (storeDef) {
        // '10:00' and '10:00:00' are the same time, so the new text isn't a change
        let { zonelessInput } = def

        if (isItemEqual(storeDef, { ...def, zonelessInput: storeDef.zonelessInput })) {
          def = Object.assign(storeDef, { zonelessInput })
        }
      }

      entry.item = {
        def,
        instance: isItemEqual(storeInstance, instance) ? storeInstance : instance,
      }
    }
  }

  return { ...eventSource, parseInputs, entries }
}

// what parsing an event depends on besides the event
function getParseInputs(eventSource: EventSource<any>, context: CalendarContext): unknown[] {
  let { options, dateEnv } = context

  return [
    ...getContextParseInputs(context),
    eventSource.defaultAllDay,
    // without a transform, the same object is the same input. With one, or before, it isn't
    Boolean(eventSource.eventDataTransform || options.eventDataTransform),
    options.eventTimeZone || (isSourceFetched(eventSource, context) && dateEnv.zone),
  ]
}

function isSourceFetched(eventSource: EventSource<any>, { pluginHooks }: CalendarContext): boolean {
  return !pluginHooks.eventSourceDefs[eventSource.sourceDefId].ignoreRange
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
  transforms: (EventInputTransformer | undefined | null)[],
): { raws: EventInput[], inputs: EventInput[] } {
  transforms = transforms.filter(Boolean)

  if (!transforms.length) {
    return { raws: rawEvents, inputs: rawEvents }
  }

  let raws: EventInput[] = []
  let inputs: EventInput[] = []

  for (let raw of rawEvents) {
    let input: EventInput | false = raw

    for (let transform of transforms) {
      if (input) {
        input = transform(input) ?? input // nothing returned? the event itself
      }
    }

    if (input) {
      raws.push(raw)
      inputs.push(input)
    }
  }

  return { raws, inputs }
}
