import { keepEqualValues } from '@fullcalendar/preact/protected-api'
import { ResourceAction } from '../actions'
import { ResourceHash } from '../../resource'
import { buildResourceHash } from '../../resource-entries'
import { ResourceSource } from '../../resource-sources/resource-source'

export function reduceResourceStore(
  store: ResourceHash | null,
  action: ResourceAction | null,
  source: ResourceSource<any>,
): ResourceHash {
  if (!store || !action) {
    return {}
  }

  switch (action.type) {
    case 'RESET_RESOURCE_SOURCE': // the `resources` option, removed: no resources
      return source ? store : {}

    case 'RECEIVE_RESOURCES':
      return source && source.latestFetchId === action.fetchId // a source removed mid-fetch has none
        ? keepEqualValues(store, buildResourceHash(source.entries))
        : store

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
