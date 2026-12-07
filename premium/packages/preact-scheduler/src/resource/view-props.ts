import {
  ViewProps, ViewPropsTransformer, CalendarContentProps, EventStore, memoize, mapHash,
  EventUi, isPropsEqualShallow, EventUiBases, EventUiHash, EventDef, combineEventUis,
} from '@fullcalendar/preact/protected-api'
import { ResourceHash } from './resource'
import { ResourceEntityExpansions } from './store/reducers/resource-entity-expansions'

// for when resource views need resource data

export interface ResourceViewProps extends ViewProps {
  resourceStore: ResourceHash
  rawEventStore: EventStore // unlike ViewProps.eventStore, has no interaction-mirror substitutions
  resourceEntityExpansions: ResourceEntityExpansions
}

/*
Passes resource data through untouched. filterResourcesWithEvents is applied by each view
via resource/resource-filtering, so a view's whole visibility policy — view-wide and,
for the vertical views, per-date — lives in one place instead of straddling this transformer.
Views filter against rawEventStore so resources don't vanish while an event is being dragged.

CONSEQUENCE: declaring `needsResourceData` no longer buys a view filtering for free. A new
resource view must call filterResourceStore itself or filterResourcesWithEvents silently
does nothing for it.
*/
export class ResourceDataAdder implements ViewPropsTransformer {
  transform(viewProps: ViewProps, calendarProps: CalendarContentProps) {
    if (calendarProps.viewSpec.optionDefaults.needsResourceData) {
      return {
        resourceStore: calendarProps.resourceStore,
        rawEventStore: calendarProps.eventStore,
        resourceEntityExpansions: calendarProps.resourceEntityExpansions,
      }
    }
    return null
  }
}

/*
For views without resources: each event gets its resources' UI (coloring, constraints, etc.).
Views with resources get a resource's UI per section instead, from the splitter.
*/
export class ResourceEventConfigAdder implements ViewPropsTransformer {
  buildResourceEventUis = memoize(buildResourceEventUis, isPropsEqualShallow)
  buildGetResourcesEventUi = memoize(buildGetResourcesEventUi) // changes only when a resource's UI does
  addGetExtraUi = memoize(addGetExtraUi)

  transform(viewProps: ViewProps, calendarProps: CalendarContentProps) {
    if (!calendarProps.viewSpec.optionDefaults.needsResourceData) {
      return {
        eventUiBases: this.addGetExtraUi(
          viewProps.eventUiBases,
          this.buildGetResourcesEventUi(this.buildResourceEventUis(calendarProps.resourceStore)),
        ),
      }
    }
    return null
  }
}

function buildResourceEventUis(resourceStore: ResourceHash): EventUiHash {
  return mapHash(resourceStore, (resource) => resource.ui)
}

function buildGetResourcesEventUi(resourceEventUis: EventUiHash) {
  return (eventDef: EventDef): EventUi | undefined => {
    let { resourceIds } = eventDef

    if (resourceIds.length === 1) {
      return resourceEventUis[resourceIds[0]]
    }

    let parts: EventUi[] = []

    // first resource takes precedence, which fights with the ordering of combineEventUis, thus the unshifts
    for (let resourceId of resourceIds) {
      if (resourceEventUis[resourceId]) {
        parts.unshift(resourceEventUis[resourceId])
      }
    }

    return parts.length ? combineEventUis(parts) : undefined
  }
}

function addGetExtraUi(
  eventUiBases: EventUiBases,
  getExtraUi: (eventDef: EventDef) => EventUi | undefined,
): EventUiBases {
  return { ...eventUiBases, getExtraUi }
}
