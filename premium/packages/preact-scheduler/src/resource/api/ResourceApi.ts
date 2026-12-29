import { EventApi } from '@fullcalendar/preact/public-api'
import { LiveApi, LiveApis, getEventApi, warn, CalendarContext, Dictionary } from '@fullcalendar/preact/protected-api'
import { Resource, getPublicId, ResourceHash } from '../resource'

/*
With `new`, it's a copy of the resource at a moment, like `oldResource`. For its one live object, use getResourceApi
*/
export class ResourceApi extends LiveApi<ResourceHash> {
  constructor(
    context: CalendarContext,
    public _resource: Resource,
  ) {
    super(context, _resource.id)
  }

  _takeRecord(resourceStore: ResourceHash = Object.create(null)): boolean { // none without the resource plugin
    let resource = resourceStore[this._id]

    if (resource && resource !== this._resource) {
      this._resource = resource
      this._revision += 1
    }
    return Boolean(resource)
  }

  // before a change. A copy may be behind. Returns whether the resource can be changed
  private prepareChange(): boolean {
    let isInCalendar = this._takeRecord(this._context.resourceStore)

    if (!isInCalendar) {
      warn('A resource that isn\'t in the calendar anymore can\'t be changed.')
    }
    return isInCalendar
  }

  setProp(name: string, value: any) {
    if (!this.prepareChange()) {
      return
    }

    let oldResource = this._resource

    this._context.dispatch({
      type: 'SET_RESOURCE_PROP',
      resourceId: oldResource.id,
      propName: name,
      propValue: value,
    })

    this.triggerChange(oldResource)
  }

  setExtendedProp(name: string, value: any) {
    if (!this.prepareChange()) {
      return
    }

    let oldResource = this._resource

    this._context.dispatch({
      type: 'SET_RESOURCE_EXTENDED_PROP',
      resourceId: oldResource.id,
      propName: name,
      propValue: value,
    })

    this.triggerChange(oldResource)
  }

  // after a prop change: resourceChange
  private triggerChange(oldResource: Resource) {
    let context = this._context
    let resourceId = oldResource.id

    this._takeRecord(context.resourceStore) // if it's a copy

    context.emitter.trigger('resourceChange', {
      oldResource: new ResourceApi(context, oldResource),
      resource: getResourceApi(context, oldResource),
      revert() {
        context.dispatch({
          type: 'ADD_RESOURCE', // function as a merge. TODO: rename
          resourceHash: {
            [resourceId]: oldResource,
          },
        })
      },
    })
  }

  remove() {
    if (!this.prepareChange()) {
      return
    }

    let context = this._context
    let internalResource = this._resource
    let resource = getResourceApi(context, internalResource)
    let resourceId = internalResource.id

    context.dispatch({
      type: 'REMOVE_RESOURCE',
      resourceId,
    })

    context.emitter.trigger('resourceRemove', {
      resource,
      revert() {
        getResourceApis(context).add(resource)
        context.dispatch({
          type: 'ADD_RESOURCE', // function as a merge. TODO: rename
          resourceHash: {
            [resourceId]: internalResource,
          },
        })
      },
    })
  }

  getParent(): ResourceApi | null {
    let context = this._context
    let parent = context.resourceStore[this._resource.parentId]

    return parent ? getResourceApi(context, parent) : null
  }

  getChildren(): ResourceApi[] {
    let thisResourceId = this._resource.id
    let context = this._context
    let { resourceStore } = context
    let childApis: ResourceApi[] = []

    for (let resourceId in resourceStore) {
      if (resourceStore[resourceId].parentId === thisResourceId) {
        childApis.push(getResourceApi(context, resourceStore[resourceId]))
      }
    }

    return childApis
  }

  /*
  this is really inefficient!
  TODO: make EventApi::resourceIds a hash or keep an index in the Calendar's state
  */
  getEvents(): EventApi[] {
    let thisResourceId = this._resource.id
    let context = this._context
    let { defs, instances } = context.eventStore
    let eventApis: EventApi[] = []

    for (let instanceId in instances) {
      let instance = instances[instanceId]
      let def = defs[instance.defId]

      if (def.resourceIds.indexOf(thisResourceId) !== -1) { // inefficient!!!
        eventApis.push(getEventApi(context, def, instance))
      }
    }

    return eventApis
  }

  get id(): string { return getPublicId(this._resource.id) }
  get title(): string { return this._resource.title }
  get eventConstraint(): any { return this._resource.ui.constraints[0] || null } // TODO: better type
  get eventOverlap(): boolean { return this._resource.ui.overlap }
  get eventAllow(): any { return this._resource.ui.allows[0] || null } // TODO: better type
  get eventColor(): string { return this._resource.ui.color }
  get eventContrastColor(): string { return this._resource.ui.contrastColor }

  // NOTE: user can't modify these because Object.freeze was called in event-def parsing
  get eventClass(): string { return this._resource.ui.className }
  get extendedProps() { return this._resource.extendedProps }

  toPlainObject(settings: { collapseExtendedProps?: boolean } = {}) {
    let internal = this._resource
    let { ui } = internal
    let publicId = this.id
    let res: Dictionary = {}

    if (publicId) {
      res.id = publicId
    }

    if (internal.title) {
      res.title = internal.title
    }

    if (ui.color) {
      res.eventColor = ui.color
    }

    if (ui.contrastColor) {
      res.eventContrastColor = ui.contrastColor
    }

    if (ui.className) {
      res.eventClass = ui.className
    }

    if (Object.keys(internal.extendedProps).length) {
      if (settings.collapseExtendedProps) {
        Object.assign(res, internal.extendedProps)
      } else {
        res.extendedProps = internal.extendedProps
      }
    }

    return res
  }

  toJSON() {
    return this.toPlainObject()
  }
}

declare module '@fullcalendar/preact/protected-api' {
  interface CalendarApiImpl {
    _resourceApis?: LiveApis<ResourceHash, ResourceApi>
  }
}

export function getResourceApis({ calendarApi }: CalendarContext): LiveApis<ResourceHash, ResourceApi> {
  return calendarApi._resourceApis ??= new LiveApis(calendarApi, (data) => data.resourceStore)
}

// the resource's one live object
export function getResourceApi(context: CalendarContext, resource: Resource): ResourceApi {
  return getResourceApis(context).get(resource.id, () => new ResourceApi(context, resource))
}

export function buildResourceApis(resourceStore: ResourceHash, context: CalendarContext) {
  let resourceApis: ResourceApi[] = []

  for (let resourceId in resourceStore) {
    resourceApis.push(getResourceApi(context, resourceStore[resourceId]))
  }

  return resourceApis
}
