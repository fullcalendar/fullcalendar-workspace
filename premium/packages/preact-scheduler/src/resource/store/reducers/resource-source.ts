import { DateProfile, rangesEqual, DateRange, guid, CalendarContext, startFetch, receiveFetch, clearFetch } from '@fullcalendar/preact/protected-api'
import { ResourceSource } from '../../resource-sources/resource-source'
import { parseResourceSource } from '../../resource-sources/resource-source-parse'
import { parseSourceResources } from '../../resource-entries'
import { ResourceHash } from '../../resource'
import { getResourceSourceDef } from '../../resource-sources/resource-source-defs'
import { ResourceAction } from '../actions'

/*
`source` is undefined on the first reduce, and null when there's none: no resources given, or
`resources` removed
*/
export function reduceResourceSource(
  source: ResourceSource<any> | null | undefined,
  action: ResourceAction | null,
  resourceStore: ResourceHash | undefined, // the previous
  context: CalendarContext & { dateProfile: DateProfile },
): ResourceSource<any> | null {
  let { options, dateProfile, calendarApi } = context

  if (source === undefined || !action) {
    return createSource(
      calendarApi.getOption('initialResources') || calendarApi.getOption('resources'),
      null,
      false,
      dateProfile.activeRange,
      options.refetchResourcesOnNavigate,
      context,
    )
  }

  if (source && !dateProfile.activeRange && options.refetchResourcesOnNavigate && !doesSourceIgnoreRange(source)) {
    source = clearFetch(source)
  }

  if (action.type === 'RESET_RESOURCE_SOURCE') { // from the `resources` change handler
    return createSource(
      action.resourceSourceInput,
      source,
      action.mayBeEdited,
      dateProfile.activeRange,
      options.refetchResourcesOnNavigate,
      context,
    )
  }

  if (!source) {
    return null
  }

  switch (action.type) {

    case 'IDLE':
      return action.datesMoved // by an option, once what was queued behind it has run
        ? handleRangeChange(source, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)
        : source

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      return handleRangeChange(source, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)

    case 'RECEIVE_RESOURCES':
    case 'RECEIVE_RESOURCE_ERROR':
      if (source.latestFetchId !== action.fetchId) { // outdated
        return source
      }

      source = receiveFetch(source, action.type === 'RECEIVE_RESOURCE_ERROR')

      return action.type === 'RECEIVE_RESOURCES'
        ? parseSourceResources(source, action.rawResources, action.mayBeEdited, resourceStore, context)
        : source

    case 'REFETCH_RESOURCES':
      return fetchSource(source, dateProfile.activeRange, context)

    default:
      return source
  }
}

function createSource(
  input,
  prevSource: ResourceSource<any> | null,
  mayBeEdited: boolean,
  activeRange: DateRange,
  refetchResourcesOnNavigate,
  context: CalendarContext,
) {
  let source = input ? parseResourceSource(input) : null // also null if no def takes it

  if (!source) {
    return null
  }

  if (prevSource) { // an unchanged resource is kept, whichever source gives it
    source = { ...source, entries: prevSource.entries, parseInputs: prevSource.parseInputs }
  }

  return fetchSource(
    source,
    refetchResourcesOnNavigate ? activeRange : null,
    context,
    mayBeEdited || !doesSourceIgnoreRange(source),
  )
}

function handleRangeChange(
  source: ResourceSource<any>,
  activeRange: DateRange,
  refetchResourcesOnNavigate,
  context: CalendarContext,
): ResourceSource<any> {
  if (
    activeRange && refetchResourcesOnNavigate &&
    !doesSourceIgnoreRange(source) &&
    (!source.fetchRange || !rangesEqual(source.fetchRange, activeRange))
  ) {
    return fetchSource(source, activeRange, context)
  }
  return source
}

function doesSourceIgnoreRange(source: ResourceSource<any>) {
  return Boolean(getResourceSourceDef(source.sourceDefId).ignoreRange)
}

// allocate the fetch id, fetch (synchronous results queue right here), then mark it
function fetchSource(
  source: ResourceSource<any>,
  fetchRange: DateRange | null,
  context: CalendarContext,
  mayBeEdited = true, // a function may give the same objects again, edited, which is why the app refetched
): ResourceSource<any> {
  let sourceDef = getResourceSourceDef(source.sourceDefId)
  if (!fetchRange && context.options.refetchResourcesOnNavigate && !sourceDef.ignoreRange) {
    return source
  }
  let fetchId = guid()

  // results come back as actions
  try {
    sourceDef.fetch(
      {
        resourceSource: source,
        range: fetchRange,
        context,
      },
      (res) => {
        context.dispatch({
          type: 'RECEIVE_RESOURCES',
          fetchId,
          fetchRange,
          rawResources: res.rawResources,
          mayBeEdited,
        })
      },
      (error) => {
        receiveError(error)
      },
    )
  } catch (error) {
    receiveError(error, true)
  }

  return startFetch(source, fetchId, fetchRange)

  function receiveError(error: Error, isThrown = false) {
    context.dispatch({
      type: 'RECEIVE_RESOURCE_ERROR',
      fetchId,
      fetchRange,
      error,
      isThrown,
    })
  }
}
