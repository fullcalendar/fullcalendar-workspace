import { EventSource, EventSourceHash } from '../../event-sources/event-source'
import { parseEventSource, buildEventSourceRefiners } from '../../event-sources/event-source-parse'
import { arrayToHash, filterHash, isInputEqual } from '../../util/object'
import { DateRange, rangesEqual } from '../../datelib/date-range'
import { parseSourceEvents } from '../../events/event-entries'
import { EventStore } from '../../events/event-store'
import { EventInput } from '../../events/event-parse'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { Action } from '../actions'
import { guid } from '../../util/misc'
import { CalendarContext } from '../../context/CalendarContext'
import { CalendarOptions } from '../../options/options'
import { warn } from '../../util/warn'
import { clearFetch, receiveFetch, startFetch } from '../../data-sources/source'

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

  if (!activeRange) {
    let cleared: EventSourceHash | undefined
    for (const id in eventSources) {
      const source = eventSources[id]
      if (doesSourceNeedRange(source, context)) {
        const next = clearFetch(source)
        if (next !== source) {
          cleared = cleared || { ...eventSources }
          cleared[id] = next
        }
      }
    }
    eventSources = cleared || eventSources
  }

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

    case 'IDLE':
      // an option moved the dates, and what was queued behind it has run: a source left that wasn't asked for
      // them is asked now
      if (action.datesMoved && activeRange) {
        return fetchDirtySources(eventSources, activeRange, false, context)
      }
      return eventSources

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      if (activeRange) {
        return fetchDirtySources(eventSources, activeRange, true, context)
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

      // an option moved the dates since it was asked, and it's asked again once the queue has run. Until
      // then it stays fetching, and this answer is outdated like any other
      if (doesSourceNeedRange(eventSource, context) && isOutsideAsked(eventSource, activeRange)) {
        return { ...eventSources, [action.sourceId]: { ...eventSource, latestFetchId: '', fetchRange: null } }
      }

      eventSource = receiveFetch(eventSource, action.type === 'RECEIVE_EVENT_ERROR')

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
  context: CalendarContext,
) {
  let activeRange = dateProfile ? dateProfile.activeRange : null // need this check?

  return fetchSourcesByIds(
    eventSources,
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

  hash = fetchSourcesByIds(hash, hash, fetchRange, false, context)

  return { ...eventSourceHash, ...hash }
}

function removeSource(eventSourceHash: EventSourceHash, sourceId: string): EventSourceHash {
  return filterHash(eventSourceHash, (eventSource: EventSource<any>) => eventSource.sourceId !== sourceId)
}

function fetchDirtySources(
  sourceHash: EventSourceHash,
  fetchRange: DateRange,
  isNavigation: boolean,
  context: CalendarContext,
): EventSourceHash {
  return fetchSourcesByIds(
    sourceHash,
    filterHash(sourceHash, (eventSource) => isSourceDirty(eventSource, fetchRange, isNavigation, context)),
    fetchRange,
    false,
    context,
  )
}

/*
Navigation fetches again without `lazyFetching`, and when a fetch is in progress. An option that moved the
dates only asks a source that wasn't last asked for them: one added or fetched again since is left. Without
`lazyFetching` that means for exactly them
*/
function isSourceDirty(
  eventSource: EventSource<any>,
  fetchRange: DateRange,
  isNavigation: boolean,
  context: CalendarContext,
) {
  if (!doesSourceNeedRange(eventSource, context)) {
    return !eventSource.latestFetchId
  }
  let { lazyFetching } = context.options

  return (isNavigation && (!lazyFetching || eventSource.isFetching)) ||
      isOutsideAsked(eventSource, fetchRange) ||
      (!lazyFetching && !rangesEqual(eventSource.fetchRange, fetchRange))
}

// whether the dates a source was last asked for leave some of these out
function isOutsideAsked(eventSource: EventSource<any>, range: DateRange): boolean {
  let asked = eventSource.fetchRange

  return !asked || range.start < asked.start || range.end > asked.end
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

    if (sourceIdHash[sourceId] && (fetchRange || !doesSourceNeedRange(source, context))) {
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
  try {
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

        receiveError(error)
      },
    )
  } catch (error) {
    receiveError(error, true)
  }

  return startFetch(eventSource, fetchId, fetchRange)

  function receiveError(error: Error, isThrown = false) {
    context.dispatch({
      type: 'RECEIVE_EVENT_ERROR',
      sourceId: eventSource.sourceId,
      fetchId,
      fetchRange,
      error,
      isThrown,
    })
  }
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
