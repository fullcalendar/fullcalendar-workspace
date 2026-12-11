import { CalendarContext, keepEqualValues, PARSED_ITEM_DEPTH } from '@fullcalendar/preact/protected-api'
import { ResourceAction } from '../actions'
import { ResourceHash, ResourceInput, parseResource } from '../../resource'
import { ResourceSource } from '../../resource-sources/resource-source'

export function reduceResourceStore(
  store: ResourceHash | null,
  action: ResourceAction | null,
  source: ResourceSource<any>,
  context: CalendarContext,
): ResourceHash {
  if (!store || !action) {
    return {}
  }

  switch (action.type) {
    case 'RESET_RESOURCE_SOURCE': // the `resources` option, removed: no resources
      return source ? store : {}

    case 'RECEIVE_RESOURCES':
      return receiveRawResources(store, action.rawResources, action.fetchId, source, context)

    case 'ADD_RESOURCE':
      return addResource(store, action.resourceHash)

    case 'REMOVE_RESOURCE':
      return removeResource(store, action.resourceId)

    case 'SET_RESOURCE_PROP':
      return setResourceProp(store, action.resourceId, action.propName, action.propValue)

    case 'SET_RESOURCE_EXTENDED_PROP':
      return setResourceExtendedProp(store, action.resourceId, action.propName, action.propValue)

    default:
      return store
  }
}

function receiveRawResources(
  existingStore: ResourceHash,
  inputs: ResourceInput[],
  fetchId: string,
  source: ResourceSource<any>,
  context: CalendarContext,
): ResourceHash {
  if (source && source.latestFetchId === fetchId) { // a source removed mid-fetch has none
    let nextStore: ResourceHash = {}

    for (let input of inputs) {
      parseResource(input, '', nextStore, context)
    }

    // an unchanged resource keeps its object, so the views re-render only what changed
    return keepEqualValues(existingStore, nextStore, PARSED_ITEM_DEPTH)
  }

  return existingStore
}

function addResource(existingStore: ResourceHash, additions: ResourceHash) {
  // TODO: warn about duplicate IDs

  return { ...existingStore, ...additions }
}

function removeResource(existingStore: ResourceHash, resourceId: string) {
  let newStore = { ...existingStore } as ResourceHash

  delete newStore[resourceId]

  // promote children
  for (let childResourceId in newStore) { // a child, *maybe* but probably not
    if (newStore[childResourceId].parentId === resourceId) {
      newStore[childResourceId] = {
        ...newStore[childResourceId],
        parentId: '',
      }
    }
  }

  return newStore
}

function setResourceProp(existingStore: ResourceHash, resourceId: string, name: string, value: any): ResourceHash {
  let existingResource = existingStore[resourceId]

  // TODO: sanitization

  if (existingResource) {
    return {
      ...existingStore,
      [resourceId]: {
        ...existingResource,
        [name]: value,
      },
    }
  }

  return existingStore
}

function setResourceExtendedProp(existingStore: ResourceHash, resourceId: string, name: string, value: any): ResourceHash {
  let existingResource = existingStore[resourceId]

  if (existingResource) {
    return {
      ...existingStore,
      [resourceId]: {
        ...existingResource,
        extendedProps: {
          ...existingResource.extendedProps,
          [name]: value,
        },
      },
    }
  }

  return existingStore
}
