import { SplittableProps, EventUi, isPropsValid, Constraint, mergeEventStores, CalendarContext } from '@fullcalendar/preact/protected-api'
import { ResourceSplitter } from './ResourceSplitter'

export function isPropsValidWithResources(combinedProps: SplittableProps, context: CalendarContext): boolean {
  let splitter = new ResourceSplitter()

  let sets = splitter.splitProps({
    ...combinedProps,
    resourceStore: context.getCurrentData().resourceStore,
  })

  for (let resourceId in sets) {
    let props = sets[resourceId]

    // merge in event data from the non-resource segment
    if (resourceId && sets['']) { // current segment is not the non-resource one, and there IS a non-resource one
      props = {
        ...props,
        eventStore: mergeEventStores(sets[''].eventStore, props.eventStore),
      }
    }

    if (!isPropsValid(props, context, { resourceId }, filterConfig.bind(null, resourceId))) {
      return false
    }
  }

  return true
}

function filterConfig(resourceId, config: EventUi) {
  return {
    ...config,
    constraints: filterConstraints(resourceId, config.constraints),
  }
}

function filterConstraints(resourceId: string, constraints: Constraint[]) {
  return constraints.map((constraint) => {
    if (Array.isArray(constraint)) { // events
      // if any of the events define constraints to resources that are NOT this resource,
      // then this resource is unconditionally prohibited, which is what a `false` value does.
      for (let { def } of constraint) {
        if (def.resourceIds.length && def.resourceIds.indexOf(resourceId) === -1) { // TODO: use a hash?!!! (for other reasons too)
          return false
        }
      }
    }

    return constraint
  })
}
