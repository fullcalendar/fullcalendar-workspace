import { CalendarContext, Entry, getContextParseInputs, isArraysEqual, isItemEqual, reconcileList } from '@fullcalendar/preact/protected-api'
import { parseResource, Resource, ResourceHash, ResourceInput } from './resource'
import { ResourceSource } from './resource-sources/resource-source'

/*
What the resource source remembers of the resources it gave, so that the next time only those that
changed are parsed. As event-entries.ts does for events
*/

// the source with its resources parsed from `rawResources`
export function parseSourceResources(
  source: ResourceSource<any>,
  rawResources: ResourceInput[],
  mayBeEdited: boolean, // the objects themselves, in place
  resourceStore: ResourceHash,
  context: CalendarContext,
): ResourceSource<any> {
  let parseInputs = [...getContextParseInputs(context), context.dateEnv.zone] // for business hours
  let isStale = !isArraysEqual(parseInputs, source.parseInputs)

  return {
    ...source,
    parseInputs,
    entries: parseResources(source.entries, rawResources, mayBeEdited, isStale, resourceStore, context),
  }
}

// including the resources in `children`, each after its parent
export function parseResources(
  prevEntries: Entry<Resource>[],
  rawResources: ResourceInput[],
  mayBeEdited: boolean,
  isStale: boolean,
  resourceStore: ResourceHash,
  context: CalendarContext,
): Entry<Resource>[] {
  let { raws, inputs, parentIndexes } = flattenResources(rawResources)
  let entries = reconcileList(
    prevEntries,
    raws,
    inputs,
    (input, id) => parseResource(input, id, context),
    mayBeEdited,
    isStale,
  )

  entries.forEach((entry, i) => {
    let { item } = entry
    let storeItem = resourceStore[item.id]
    let parentEntry = entries[parentIndexes[i]]
    let parentId = String(inputs[i].parentId ?? '') || (parentEntry ? parentEntry.item.id : '')

    if (item.parentId !== parentId) { // moved, or it's new and nested
      item = { ...item, parentId }
    }

    // the one in the store if it's equal, so the views re-render only what changed
    entry.item = isItemEqual(storeItem, item) ? storeItem : item
  })

  return entries
}

/*
`inputs` are the resources without their `children`, which are compared on their own. The same array as
`raws` if none has any. A resource with the `id` of one before it is left out, with its children
*/
function flattenResources(rawResources: ResourceInput[]): {
  raws: ResourceInput[]
  inputs: ResourceInput[]
  parentIndexes: (number | undefined)[]
} {
  let raws: ResourceInput[] = []
  let inputs: ResourceInput[] = []
  let parentIndexes: (number | undefined)[] = []
  let ids = new Set<string>()
  let hasChildren = false

  function addResources(siblings: ResourceInput[], parentIndex?: number) {
    for (let raw of siblings) {
      let { children, ...input } = raw
      let id = raw.id != null ? String(raw.id) : ''

      if (!ids.has(id)) {
        let index = raws.length

        if (id) {
          ids.add(id)
        }

        raws.push(raw)
        inputs.push(children ? input : raw)
        parentIndexes.push(parentIndex)

        if (children) {
          hasChildren = true
          addResources(children, index)
        }
      }
    }
  }

  addResources(rawResources)

  return { raws, inputs: hasChildren ? inputs : raws, parentIndexes }
}

export function buildResourceHash(entries: Entry<Resource>[]): ResourceHash {
  let hash: ResourceHash = {}

  for (let { item } of entries) {
    hash[item.id] = item
  }

  return hash
}
