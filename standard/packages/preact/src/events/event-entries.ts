import { EventSource } from '../event-sources/event-source'
import { CalendarContext } from '../context/CalendarContext'
import { DateEnv } from '../datelib/env'
import { Entry, reconcileList } from '../data-sources/reconcile'
import { isArraysEqual } from '../util/array'
import { isInputEqual, PARSED_ITEM_DEPTH } from '../util/object'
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

  return {
    ...eventSource,
    parseInputs,
    entries: reconcileList(
      getCurrentEntries(eventSource, eventStore),
      raws,
      inputs,
      (input, id) => parseEvent(input, eventSource, context, false, refiners, id),
      keepEqualTuple,
      mayBeEdited,
      !isArraysEqual(parseInputs, eventSource.parseInputs),
    ),
  }
}

// what parsing an event depends on besides the event
function getParseInputs(eventSource: EventSource<any>, context: CalendarContext): unknown[] {
  let { options, pluginHooks, dateEnv } = context

  return [
    pluginHooks,
    eventSource.defaultAllDay,
    options.defaultAllDay,
    options.defaultTimedEventDuration,
    options.defaultAllDayEventDuration,
    options.forceEventDuration,
    dateEnv.weekDow, // for an rrule without a WKST
    // fetched events are read in the zone the fetch asked for. Those given directly stay at the moment
    // they were first read as
    pluginHooks.eventSourceDefs[eventSource.sourceDefId].ignoreRange ? null : dateEnv.zone,
  ]
}

/*
An entry for each of the source's events in the store, where the API may have removed some, changed an
`id`, or added one to the source (addEvent)
*/
function getCurrentEntries(eventSource: EventSource<any>, eventStore: EventStore): Entry<EventTuple>[] {
  let { defs } = eventStore
  let entriesById = new Map(eventSource.entries.map((entry) => [entry.id, entry]))
  let entries: Entry<EventTuple>[] = []

  for (let id in defs) {
    let { sourceId, publicId } = defs[id]

    if (sourceId === eventSource.sourceId) {
      entries.push({ ...entriesById.get(id), id, publicId })
    }
  }

  return entries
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

/*
The previous def or instance, or both, where the new one is equal, so the views re-render only what
changed. `mayBeEdited`: an object inside extendedProps may have changed though it's the same one
*/
function keepEqualTuple(prevTuple: EventTuple, tuple: EventTuple, mayBeEdited: boolean): EventTuple {
  return {
    def: isInputEqual(prevTuple.def, tuple.def, PARSED_ITEM_DEPTH, mayBeEdited) ? prevTuple.def : tuple.def,
    instance: isInputEqual(prevTuple.instance, tuple.instance, PARSED_ITEM_DEPTH) ? prevTuple.instance : tuple.instance,
  }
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
