import { CalendarApiImpl } from '@fullcalendar/preact/protected-api'
import { ResourceApi, buildResourceApis, getResourceApi, getResourceApis } from './ResourceApi'
import { ResourceInput, ResourceHash, Resource } from '../resource'
import { buildResourceHash, parseResources } from '../resource-entries'
import { ResourceAction } from '../store/actions'

declare module '@fullcalendar/preact/public-api' {
  interface CalendarApi {
    addResource(input: ResourceInput, scrollTo?: boolean): ResourceApi
    getResourceById(id: string): ResourceApi | null
    getResources(): ResourceApi[]
    getTopLevelResources(): ResourceApi[]
    refetchResources(): void
  }
}

// TODO: more DRY
declare module '@fullcalendar/preact/protected-api' {
  interface CalendarApiImpl {
    dispatch(action: ResourceAction) // internal-only
    addResource(input: ResourceInput, scrollTo?: boolean): ResourceApi
    getResourceById(id: string): ResourceApi | null
    getResources(): ResourceApi[]
    getTopLevelResources(): ResourceApi[]
    refetchResources(): void
  }
}

CalendarApiImpl.prototype.addResource = function ( // eslint-disable-line func-names
  this: CalendarApiImpl,
  input: ResourceInput | ResourceApi,
  scrollTo = true,
) {
  let currentState = this.getCurrentData()
  let resourceHash: ResourceHash
  let resource: Resource

  if (input instanceof ResourceApi) {
    resource = input._resource
    resourceHash = { [resource.id]: resource }
  } else {
    let entries = parseResources([], [input], false, false, Object.create(null), currentState) // with its children
    resource = entries[0].item
    resourceHash = buildResourceHash(entries)
  }

  let resourceApi = input instanceof ResourceApi && input._calendarApi === this
    ? input
    : new ResourceApi(currentState, resource)

  getResourceApis(currentState).add(resourceApi)
  this.dispatch({
    type: 'ADD_RESOURCE',
    resourceHash,
  })

  if (scrollTo) {
    // TODO: wait til dispatch completes somehow
    this.trigger('_resourceScrollRequest', resource.id)
  }

  resourceApi = getResourceApi(currentState, resource)
  currentState.emitter.trigger('resourceAdd', {
    resource: resourceApi,
    revert: () => {
      this.dispatch({
        type: 'REMOVE_RESOURCE',
        resourceId: resource.id,
      })
    },
  })

  return resourceApi
}

CalendarApiImpl.prototype.getResourceById = function (this: CalendarApiImpl, id: string) { // eslint-disable-line func-names
  id = String(id)
  let currentState = this.getCurrentData() // eslint-disable-line react/no-this-in-sfc

  if (currentState.resourceStore) { // guard against calendar with no resource functionality
    let rawResource = currentState.resourceStore[id]

    if (rawResource) {
      return getResourceApi(currentState, rawResource)
    }
  }

  return null
}

CalendarApiImpl.prototype.getResources = function (this: CalendarApiImpl): ResourceApi[] { // eslint-disable-line func-names
  let currentState = this.getCurrentData()

  return buildResourceApis(currentState.resourceStore, currentState)
}

CalendarApiImpl.prototype.getTopLevelResources = function (this: CalendarApiImpl): ResourceApi[] { // eslint-disable-line func-names
  return this.getResources().filter((resourceApi) => !resourceApi._resource.parentId)
}

CalendarApiImpl.prototype.refetchResources = function (this: CalendarApiImpl) { // eslint-disable-line func-names
  this.dispatch({
    type: 'REFETCH_RESOURCES',
  })
}
