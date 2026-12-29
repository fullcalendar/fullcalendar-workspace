import { splitEventStoreByResource, EMPTY_EVENT_STORE } from './membership'
import {
  SplittableProps, DateSpan, EventStore, EventUi, EventInteractionState,
  memoize, buildSectionEventUiBases,
} from '@fullcalendar/preact/protected-api'
import { ResourceHash } from './resource'

export interface SplittableResourceProps extends SplittableProps {
  resourceStore: ResourceHash
}

/*
Splits a view's props by the resources they belong to, memoized per part.
Creates a '' entry for things with NO resource.
*/
export class ResourceSplitter {
  private splitDateSelection = memoize(splitDateSpan)
  private splitEventStore = memoize(splitEventStoreByResource)
  private splitEventDrag = memoize(splitInteraction)
  private splitEventResize = memoize(splitInteraction)
  private eventUiBuilders: { [key: string]: typeof buildSectionEventUiBases } = Object.create(null)

  splitProps(props: SplittableResourceProps): { [key: string]: SplittableProps } {
    let keyInfos: { [key: string]: { ui?: EventUi, businessHours?: EventStore } } = {
      '': {}, // needed for non-resource
      ...props.resourceStore, // already has `ui` and `businessHours` keys!
    }
    let dateSelections = this.splitDateSelection(props.dateSelection)
    let eventStores = this.splitEventStore(props.eventStore)
    let eventDrags = this.splitEventDrag(props.eventDrag)
    let eventResizes = this.splitEventResize(props.eventResize)
    const splitProps: { [key: string]: SplittableProps } = Object.create(null)
    const builders: typeof this.eventUiBuilders = Object.create(null)

    for (let key in keyInfos) {
      let keyInfo = keyInfos[key]
      let eventStore = eventStores[key] || EMPTY_EVENT_STORE
      const buildEventUi = builders[key] = this.eventUiBuilders[key] || memoize(buildSectionEventUiBases)

      splitProps[key] = {
        businessHours: keyInfo.businessHours || props.businessHours,
        dateSelection: dateSelections[key] || null,
        eventStore,
        eventUiBases: buildEventUi(props.eventUiBases, keyInfo.ui),
        eventDrag: eventDrags[key] || null,
        eventResize: eventResizes[key] || null,
        eventSelection: eventStore.instances[props.eventSelection] ? props.eventSelection : '',
      }
    }

    this.eventUiBuilders = builders
    return splitProps
  }
}

function splitDateSpan(dateSpan: DateSpan | null): { [key: string]: DateSpan } {
  const dateSpans = Object.create(null)
  if (dateSpan) {
    dateSpans[dateSpan.resourceId || ''] = dateSpan
  }
  return dateSpans
}

function splitInteraction(interaction: EventInteractionState | null): { [key: string]: EventInteractionState } {
  let splitStates: { [key: string]: EventInteractionState } = Object.create(null)

  if (interaction) {
    const affectedStores = splitEventStoreByResource(interaction.affectedEvents)
    const mutatedStores = splitEventStoreByResource(interaction.mutatedEvents)

    let populate = (key: string) => {
      if (!splitStates[key]) {
        splitStates[key] = {
          affectedEvents: affectedStores[key] || EMPTY_EVENT_STORE,
          mutatedEvents: mutatedStores[key] || EMPTY_EVENT_STORE,
          isEvent: interaction.isEvent,
        }
      }
    }

    for (let key in affectedStores) {
      populate(key)
    }

    for (let key in mutatedStores) {
      populate(key)
    }
  }

  return splitStates
}
