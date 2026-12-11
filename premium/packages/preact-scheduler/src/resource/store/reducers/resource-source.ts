import { DateProfile, rangesEqual, DateRange, guid, CalendarContext, startFetch, receiveFetch } from '@fullcalendar/preact/protected-api'
import { ResourceSource } from '../../resource-sources/resource-source'
import { parseResourceSource } from '../../resource-sources/resource-source-parse'
import { getResourceSourceDef } from '../../resource-sources/resource-source-defs'
import { ResourceAction } from '../actions'

/*
`source` is undefined on the first reduce, and null when there's none: no resources given, or
`resources` removed
*/
export function reduceResourceSource(
  source: ResourceSource<any> | null | undefined,
  action: ResourceAction | null,
  context: CalendarContext & { dateProfile: DateProfile },
): ResourceSource<any> | null {
  let { options, dateProfile, calendarApi } = context

  if (source === undefined || !action) {
    return createSource(
      calendarApi.getOption('initialResources') || calendarApi.getOption('resources'),
      dateProfile.activeRange,
      options.refetchResourcesOnNavigate,
      context,
    )
  }

  if (action.type === 'RESET_RESOURCE_SOURCE') { // from the `resources` change handler
    return createSource(action.resourceSourceInput, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)
  }

  if (!source) {
    return null
  }

  switch (action.type) {

    case 'PREV': // TODO: how do we track all actions that affect dateProfile :(
    case 'NEXT':
    case 'CHANGE_DATE':
    case 'CHANGE_VIEW_TYPE':
    case 'REFRESH_DATE_PROFILE':
      return handleRangeChange(source, dateProfile.activeRange, options.refetchResourcesOnNavigate, context)

    case 'RECEIVE_RESOURCES':
    case 'RECEIVE_RESOURCE_ERROR':
      return receiveFetch(source, action.fetchId, action.fetchRange)

    case 'REFETCH_RESOURCES':
      return fetchSource(source, dateProfile.activeRange, context)

    default:
      return source
  }
}

function createSource(
  input,
  activeRange: DateRange,
  refetchResourcesOnNavigate,
  context: CalendarContext,
) {
  let source = input ? parseResourceSource(input) : null // also null if no def takes it

  return source && fetchSource(source, refetchResourcesOnNavigate ? activeRange : null, context)
}

function handleRangeChange(
  source: ResourceSource<any>,
  activeRange: DateRange,
  refetchResourcesOnNavigate,
  context: CalendarContext,
): ResourceSource<any> {
  if (
    refetchResourcesOnNavigate &&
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
): ResourceSource<any> {
  let sourceDef = getResourceSourceDef(source.sourceDefId)
  let fetchId = guid()

  // results come back as actions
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
      })
    },
    (error) => {
      context.dispatch({
        type: 'RECEIVE_RESOURCE_ERROR',
        fetchId,
        fetchRange,
        error,
      })
    },
  )

  return startFetch(source, fetchId)
}
