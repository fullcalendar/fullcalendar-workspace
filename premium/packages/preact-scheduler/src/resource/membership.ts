import { EventDef, EventStore, createEmptyEventStore } from '@fullcalendar/preact/protected-api'

const NO_RESOURCE_KEYS = ['']
export const EMPTY_EVENT_STORE = createEmptyEventStore()

export function getDefResourceKeys(def: EventDef): string[] {
  return def.resourceIds.length ? def.resourceIds : NO_RESOURCE_KEYS
}

// Keep instance order within every resource, including unassigned events during validation.
export function splitEventStoreByResource(
  eventStore: EventStore,
  keys?: Set<string>,
  // an event whose keys include '' goes in every one of `keys`. For validation's other events only
  isUnassignedInAll?: boolean,
): { [key: string]: EventStore } {
  let stores: { [key: string]: EventStore } = Object.create(null)
  let { defs, instances } = eventStore
  function getKeys(def: EventDef): Iterable<string> {
    const ids = getDefResourceKeys(def)
    return isUnassignedInAll && ids.includes('') ? keys : ids
  }

  for (let defId in defs) {
    for (let key of getKeys(defs[defId])) {
      if (!keys || keys.has(key)) {
        (stores[key] || (stores[key] = createEmptyEventStore())).defs[defId] = defs[defId]
      }
    }
  }

  for (let instanceId in instances) {
    let instance = instances[instanceId]

    for (let key of getKeys(defs[instance.defId])) {
      if (stores[key]) {
        stores[key].instances[instanceId] = instance
      }
    }
  }

  return stores
}
