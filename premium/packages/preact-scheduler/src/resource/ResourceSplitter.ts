import {
  SplittableProps, DateSpan, EventDef, EventStore, EventUi, EventInteractionState,
  memoize, mapHash, createEmptyEventStore, buildSectionEventUiBases,
} from '@fullcalendar/preact/protected-api'
import { ResourceHash } from './resource'

export interface SplittableResourceProps extends SplittableProps {
  resourceStore: ResourceHash
}

type KeyedEventStores = { [key: string]: EventStore }

const EMPTY_EVENT_STORE = createEmptyEventStore() // a constant, so memoized children don't re-render

/*
Splits a view's props by the resources they belong to, memoized per part.
Creates a '' entry for things with NO resource.
*/
export class ResourceSplitter {
  private getKeysForEventDefs = memoize(getKeysForEventDefs)
  private splitDateSelection = memoize(splitDateSpan)
  private splitEventStore = memoize(splitEventStore)
  private splitEventDrag = memoize(splitInteraction)
  private splitEventResize = memoize(splitInteraction)
  private eventUiBuilders: { [key: string]: typeof buildSectionEventUiBases } = {}

  splitProps(props: SplittableResourceProps): { [key: string]: SplittableProps } {
    let keyInfos: { [key: string]: { ui?: EventUi, businessHours?: EventStore } } = {
      '': {}, // needed for non-resource
      ...props.resourceStore, // already has `ui` and `businessHours` keys!
    }
    let defKeys = this.getKeysForEventDefs(props.eventStore)
    let dateSelections = this.splitDateSelection(props.dateSelection)
    let eventStores = this.splitEventStore(props.eventStore, defKeys)
    let eventDrags = this.splitEventDrag(props.eventDrag)
    let eventResizes = this.splitEventResize(props.eventResize)
    let splitProps: { [key: string]: SplittableProps } = {}

    this.eventUiBuilders = mapHash(keyInfos, (info, key) => this.eventUiBuilders[key] || memoize(buildSectionEventUiBases))

    for (let key in keyInfos) {
      let keyInfo = keyInfos[key]
      let eventStore = eventStores[key] || EMPTY_EVENT_STORE
      let buildEventUi = this.eventUiBuilders[key]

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

    return splitProps
  }
}

function getKeysForDateSpan(dateSpan: DateSpan): string[] {
  return [dateSpan.resourceId || '']
}

function getKeysForEventDef(eventDef: EventDef): string[] {
  let { resourceIds } = eventDef

  if (!resourceIds.length) {
    return ['']
  }

  return resourceIds
}

function getKeysForEventDefs(eventStore: EventStore): { [defId: string]: string[] } {
  return mapHash(eventStore.defs, getKeysForEventDef)
}

function splitDateSpan(dateSpan: DateSpan | null): { [key: string]: DateSpan } {
  let dateSpans = {}

  if (dateSpan) {
    for (let key of getKeysForDateSpan(dateSpan)) {
      dateSpans[key] = dateSpan
    }
  }

  return dateSpans
}

function splitEventStore(eventStore: EventStore, defKeys: { [defId: string]: string[] }): KeyedEventStores {
  let { defs, instances } = eventStore
  let splitStores: KeyedEventStores = {}

  for (let defId in defs) {
    for (let key of defKeys[defId]) {
      if (!splitStores[key]) {
        splitStores[key] = createEmptyEventStore()
      }

      splitStores[key].defs[defId] = defs[defId]
    }
  }

  for (let instanceId in instances) {
    let instance = instances[instanceId]

    for (let key of defKeys[instance.defId]) {
      if (splitStores[key]) { // must have already been created
        splitStores[key].instances[instanceId] = instance
      }
    }
  }

  return splitStores
}

function splitInteraction(interaction: EventInteractionState | null): { [key: string]: EventInteractionState } {
  let splitStates: { [key: string]: EventInteractionState } = {}

  if (interaction) {
    let affectedStores = splitEventStore(
      interaction.affectedEvents,
      getKeysForEventDefs(interaction.affectedEvents), // can't use cached. might be events from other calendar
    )

    // can't rely on defKeys because event data is mutated
    let mutatedStores = splitEventStore(interaction.mutatedEvents, getKeysForEventDefs(interaction.mutatedEvents))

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
