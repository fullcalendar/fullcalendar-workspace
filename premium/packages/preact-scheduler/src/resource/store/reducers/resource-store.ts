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
    return Object.create(null)
  }

  switch (action.type) {
    case 'RESET_RESOURCE_SOURCE': // the `resources` option, removed: no resources
      return source ? store : Object.create(null)

    case 'RECEIVE_RESOURCES':
      return source && source.latestFetchId === action.fetchId // a source removed mid-fetch has none
        ? keepEqualValues(store, buildResourceHash(source.entries))
        : store

    case 'ADD_RESOURCE':
      return Object.assign(Object.create(null), store, action.resourceHash)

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

function removeResource(existingStore: ResourceHash, resourceId: string) {
  const newStore: ResourceHash = Object.assign(Object.create(null), existingStore)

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
    return Object.assign(Object.create(null), existingStore, {
      [resourceId]: {
        ...existingResource,
        [name]: value,
      },
    })
  }

  return existingStore
}

function setResourceExtendedProp(existingStore: ResourceHash, resourceId: string, name: string, value: any): ResourceHash {
  let existingResource = existingStore[resourceId]

  if (existingResource) {
    return Object.assign(Object.create(null), existingStore, {
      [resourceId]: {
        ...existingResource,
        extendedProps: {
          ...existingResource.extendedProps,
          [name]: value,
        },
      },
    })
  }

  return existingStore
}
