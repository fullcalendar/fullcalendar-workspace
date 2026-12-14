import { EventSource, EventSourceHash } from '../../event-sources/event-source'
import { parseEventSource, buildEventSourceRefiners } from '../../event-sources/event-source-parse'
import { arrayToHash, filterHash, isInputEqual, mapHash } from '../../util/object'
import { DateRange } from '../../datelib/date-range'
import { DateEnv } from '../../datelib/env'
import { parseSourceEvents, rezoneSourceEvents } from '../../events/event-entries'
import { EventStore } from '../../events/event-store'
import { EventInput } from '../../events/event-parse'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { Action } from '../actions'
import { guid } from '../../util/misc'
import { CalendarContext } from '../../context/CalendarContext'
import { CalendarOptions } from '../../options/options'
import { warn } from '../../util/warn'
import { receiveFetch, startFetch } from '../../data-sources/source'

export function initEventSources(
  calendarOptions,
  dateProfile: DateProfile,
  context: CalendarContext,
) {
  let activeRange = dateProfile ? dateProfile.activeRange : null

  return addSources(
    {},
    parseInitialSources(calendarOptions, context),
    activeRange,
    context,
  )
}

export function reduceEventSources(
  eventSources: EventSourceHash,
  action: Action,
  dateProfile: DateProfile,
  eventStore: EventStore, // the previous
  context: CalendarContext,
): EventSourceHash {
  let activeRange = dateProfile ? dateProfile.activeRange : null // need this check?

  switch (action.type) {
    case 'ADD_EVENT_SOURCES': // already parsed
      return addSources(eventSources, action.sources, activeRange, context)

    case 'REMOVE_EVENT_SOURCE':
      return removeSource(eventSources, action.sourceId)

    case 'RESET_EVENT_SOURCE': {
      let eventSource = eventSources[action.sourceId]

      if (!eventSource) { // removed by an earlier action in the queue
        return eventSources
      }

      let { sourceId, latestFetchId, fetchRange, entries, parseInputs } = eventSource
      let ui = isInputEqual(eventSource.ui, action.eventSource.ui) ? eventSource.ui : action.eventSource.ui

      return {
        ...eventSources,
        [sourceId]: parseSourceEvents(
          { ...action.eventSource, sourceId, latestFetchId, fetchRange, entries, parseInputs, ui },
          // as it always has, one plain array given for another skips the callbacks
          action.replacesAll
            ? action.eventSource.meta
            : processRawEvents(action.eventSource, action.eventSource.meta, context),
          action.mayBeEdited,
          eventStore,
          context,
        ),
      }
    }

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      if (dateProfile) {
        return fetchDirtySources(eventSources, activeRange, context)
      }
      return eventSources

    case 'FETCH_EVENT_SOURCES':
      return fetchSourcesByIds(
        eventSources,
        (action as any).sourceIds ? // why no type?
          arrayToHash((action as any).sourceIds) :
          excludeStaticSources(eventSources, context),
        activeRange,
        action.isRefetch || false,
        context,
      )

    case 'RECEIVE_EVENTS':
    case 'RECEIVE_EVENT_ERROR': {
      let eventSource = eventSources[action.sourceId]

      if (!eventSource || eventSource.latestFetchId !== action.fetchId) { // removed, or outdated
        return eventSources
      }

      eventSource = receiveFetch(eventSource, action.fetchId, action.fetchRange)

      return {
        ...eventSources,
        [action.sourceId]: action.type === 'RECEIVE_EVENTS'
          // a function may give the same objects again, edited, which is why the app refetched
          ? parseSourceEvents(eventSource, action.rawEvents, true, eventStore, context)
          : eventSource,
      }
    }

    case 'REMOVE_ALL_EVENT_SOURCES':
      return {}

    default:
      return eventSources
  }
}

export function reduceEventSourcesNewTimeZone(
  eventSources: EventSourceHash,
  dateProfile: DateProfile,
  oldDateEnv: DateEnv,
  context: CalendarContext,
) {
  let activeRange = dateProfile ? dateProfile.activeRange : null // need this check?

  return fetchSourcesByIds(
    mapHash(eventSources, (eventSource) => rezoneSourceEvents(eventSource, oldDateEnv, context.dateEnv)),
    excludeStaticSources(eventSources, context),
    activeRange,
    true,
    context,
  )
}

export function computeEventSourcesLoading(eventSources: EventSourceHash): boolean {
  for (let sourceId in eventSources) {
    if (eventSources[sourceId].isFetching) {
      return true
    }
  }

  return false
}

function addSources(
  eventSourceHash: EventSourceHash,
  sources: EventSource<any>[],
  fetchRange: DateRange | null,
  context: CalendarContext,
): EventSourceHash {
  let hash: EventSourceHash = {}

  for (let source of sources) {
    hash[source.sourceId] = source
  }

  if (fetchRange) {
    hash = fetchDirtySources(hash, fetchRange, context)
  }

  return { ...eventSourceHash, ...hash }
}

function removeSource(eventSourceHash: EventSourceHash, sourceId: string): EventSourceHash {
  return filterHash(eventSourceHash, (eventSource: EventSource<any>) => eventSource.sourceId !== sourceId)
}

function fetchDirtySources(
  sourceHash: EventSourceHash,
  fetchRange: DateRange,
  context: CalendarContext,
): EventSourceHash {
  return fetchSourcesByIds(
    sourceHash,
    filterHash(sourceHash, (eventSource) => isSourceDirty(eventSource, fetchRange, context)),
    fetchRange,
    false,
    context,
  )
}

function isSourceDirty(eventSource: EventSource<any>, fetchRange: DateRange, context: CalendarContext) {
  if (!doesSourceNeedRange(eventSource, context)) {
    return !eventSource.latestFetchId
  }
  return !context.options.lazyFetching ||
      !eventSource.fetchRange ||
      eventSource.isFetching || // always cancel outdated in-progress fetches
      fetchRange.start < eventSource.fetchRange.start ||
      fetchRange.end > eventSource.fetchRange.end
}

function fetchSourcesByIds(
  prevSources: EventSourceHash,
  sourceIdHash: { [sourceId: string]: any },
  fetchRange: DateRange,
  isRefetch: boolean,
  context: CalendarContext,
): EventSourceHash {
  let nextSources: EventSourceHash = {}

  for (let sourceId in prevSources) {
    let source = prevSources[sourceId]

    if (sourceIdHash[sourceId]) {
      nextSources[sourceId] = fetchSource(source, fetchRange, isRefetch, context)
    } else {
      nextSources[sourceId] = source
    }
  }

  return nextSources
}

// one source at a time: allocate the fetch id, fetch (synchronous results queue right here), then mark it
function fetchSource(
  eventSource: EventSource<any>,
  fetchRange: DateRange,
  isRefetch: boolean,
  context: CalendarContext,
) {
  let { options, calendarApi } = context
  let sourceDef = context.pluginHooks.eventSourceDefs[eventSource.sourceDefId]
  let fetchId = guid()

  // results come back as actions
  sourceDef.fetch(
    {
      eventSource,
      range: fetchRange,
      isRefetch,
      context,
    },
    (res) => {
      context.dispatch({
        type: 'RECEIVE_EVENTS',
        sourceId: eventSource.sourceId,
        fetchId,
        fetchRange,
        rawEvents: processRawEvents(eventSource, res.rawEvents, context, res.response),
      })
    },
    (error) => {
      let errorHandled = false

      if (options.eventSourceFailure) {
        options.eventSourceFailure.call(calendarApi, error)
        errorHandled = true
      }

      if (eventSource.failure) {
        eventSource.failure(error)
        errorHandled = true
      }

      if (!errorHandled) {
        warn(`Unhandled event source error: ${error.message}`, error)
      }

      context.dispatch({
        type: 'RECEIVE_EVENT_ERROR',
        sourceId: eventSource.sourceId,
        fetchId,
        fetchRange,
        error,
      })
    },
  )

  return startFetch(eventSource, fetchId)
}

// by the success callbacks, which may return others
function processRawEvents(
  eventSource: EventSource<any>,
  rawEvents: EventInput[],
  { options, calendarApi }: CalendarContext,
  response?: Response,
): EventInput[] {
  for (let callback of [options.eventSourceSuccess, eventSource.success]) {
    if (callback) {
      rawEvents = callback.call(calendarApi, rawEvents, response) || rawEvents
    }
  }

  return rawEvents
}

function excludeStaticSources(eventSources: EventSourceHash, context: CalendarContext): EventSourceHash {
  return filterHash(eventSources, (eventSource) => doesSourceNeedRange(eventSource, context))
}

function parseInitialSources(rawOptions: CalendarOptions, context: CalendarContext) {
  let refiners = buildEventSourceRefiners(context)
  let rawSources = [].concat(rawOptions.eventSources || [])
  let sources = [] // parsed

  if (rawOptions.initialEvents) {
    rawSources.unshift(rawOptions.initialEvents)
  }

  if (rawOptions.events) {
    rawSources.unshift(rawOptions.events)
  }

  for (let rawSource of rawSources) {
    let source = parseEventSource(rawSource, context, refiners)
    if (source) {
      sources.push(source)
    }
  }

  return sources
}

function doesSourceNeedRange(eventSource: EventSource<any>, context: CalendarContext) {
  let defs = context.pluginHooks.eventSourceDefs

  return !defs[eventSource.sourceDefId].ignoreRange
}
