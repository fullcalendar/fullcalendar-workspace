import { EventImpl, warn } from '@fullcalendar/preact/protected-api'
import { ResourceApi } from './ResourceApi'
import { EVENT_REFINERS } from '../event-resource-parse'

declare module '@fullcalendar/preact/public-api' {
  interface EventApi {
    getResources: () => ResourceApi[]
    setResources: (resources: (string | ResourceApi)[]) => void
  }
}

// TODO: more DRY
declare module '@fullcalendar/preact/protected-api' {
  interface EventImpl {
    getResources: () => ResourceApi[]
    setResources: (resources: (string | ResourceApi)[]) => void
  }
}

EventImpl.prototype.getResources = function (this: EventImpl): ResourceApi[] { // eslint-disable-line func-names
  let { calendarApi } = this._context

  // leaves out ids of resources that don't exist, or haven't been fetched yet
  return this._def.resourceIds
    .map((resourceId) => calendarApi.getResourceById(resourceId))
    .filter(Boolean)
}

EventImpl.prototype.setResources = function ( // eslint-disable-line func-names
  this: EventImpl,
  resources: (string | ResourceApi)[],
) {
  let resourceIds = []

  // massage resources -> resourceIds
  for (let resource of resources) {
    let resourceId = null

    if (typeof resource === 'string') {
      resourceId = resource
    } else if (typeof resource === 'number') {
      resourceId = String(resource)
    } else if (resource instanceof ResourceApi) {
      resourceId = resource.id // guaranteed to always have an ID. hmmm
    } else {
      warn(`Invalid resource value \`${resource}\`. Expected a resource ID or ResourceApi object.`)
    }

    if (resourceId) {
      resourceIds.push(resourceId)
    }
  }

  this.mutate({
    standardProps: {
      resourceIds,
    },
  })
}

// core's setProp doesn't know about the scheduler's event props (#5166)
const origSetProp = EventImpl.prototype.setProp

EventImpl.prototype.setProp = function ( // eslint-disable-line func-names
  this: EventImpl,
  name: string,
  val: any,
) {
  if (name === 'resourceEditable') {
    this.mutate({
      standardProps: {
        resourceEditable: val == null ? undefined : EVENT_REFINERS.resourceEditable(val),
      },
    })
  } else if (name === 'resourceId' || name === 'resourceIds') {
    warn('Cannot set ' + name + '. Use setResources instead.')
  } else {
    origSetProp.call(this, name, val)
  }
}
