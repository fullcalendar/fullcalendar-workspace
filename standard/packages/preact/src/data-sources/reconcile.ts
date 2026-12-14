import { guid } from '../util/misc'
import { isInputEqual, copyInput } from '../util/object'

/*
One item of a list the app gives, such as an event, and what it was parsed into, kept so that the next
list is only parsed where it changed
*/
export interface Entry<Item> {
  id: string // ours. stays as long as it's the same event
  publicId: string
  raw?: unknown // the object the app gave. the same one again is the same event
  input?: unknown // what was parsed: `raw`, or what a transform returned for it
  inputCopy?: unknown // of `input`, since the app may edit its object later
  item?: Item | null // null if it was invalid. undefined if it wasn't parsed from a list (addEvent)
}

// the fields of an event or resource, and anything below by identity
const RAW_ITEM_DEPTH = 3

/*
Matches a new list with the previous one, and parses only what's new or changed.

`inputs` are what's parsed: the same array as `raws`, or what each was made into. `mayBeEdited`: the app may
have edited the objects in place, so that the same object isn't proof of the same values. `isStale`:
something else that parsing depends on changed, so everything is parsed again, but still matched.
`isTransformed`: the app made the inputs, so the same raw isn't proof of the same input
*/
export function reconcileList<Item>(
  prevEntries: Entry<Item>[],
  raws: any[],
  inputs: any[],
  parse: (input: any, id: string) => Item | null,
  mayBeEdited: boolean,
  isStale: boolean,
  isTransformed = false,
): Entry<Item>[] {
  let matches = matchEntries(prevEntries, raws, inputs)
  let canSkipSame = !isTransformed && !mayBeEdited

  return inputs.map((input, i) => {
    let raw = raws[i]
    let publicId = getPublicId(input)
    let match = matches[i]

    if (match && match.item !== undefined && !isStale && (
      (canSkipSame && match.raw === raw) || (
        isInputEqual(match.inputCopy, input, RAW_ITEM_DEPTH, mayBeEdited) &&
        // the item has the old input's arrays and objects, so they must be unedited too
        (match.input === input || isInputEqual(match.inputCopy, match.input, RAW_ITEM_DEPTH))
      )
    )) {
      return { ...match, publicId, raw }
    }

    let id = match ? match.id : guid()

    return { id, publicId, raw, input, inputCopy: copyInput(input, RAW_ITEM_DEPTH), item: parse(input, id) }
  })
}

/*
The previous entry for each new one. First those given as the same object, for the whole list, so that
another with the same public id can't take one's entry. Then by public id: the n-th left with an id is
the n-th new one with it
*/
export function matchEntries<E extends { publicId: string, raw?: unknown }>(
  prevEntries: E[],
  raws: any[],
  inputs = raws,
): (E | undefined)[] {
  let byRaw = groupEntries(prevEntries, (entry) => entry.raw)
  let matches = raws.map((raw) => byRaw.get(raw)?.shift())
  let matched = new Set(matches)
  let byPublicId = groupEntries(prevEntries, (entry) => !matched.has(entry) && entry.publicId)

  return matches.map((match, i) => match || byPublicId.get(getPublicId(inputs[i]))?.shift())
}

function groupEntries<E>(entries: E[], getKey: (entry: E) => unknown): Map<unknown, E[]> {
  let groups = new Map<unknown, E[]>()

  for (let entry of entries) {
    let key = getKey(entry)

    if (key) {
      let group = groups.get(key)

      if (group) {
        group.push(entry)
      } else {
        groups.set(key, [entry])
      }
    }
  }

  return groups
}

function getPublicId(input: any): string {
  return input && input.id != null ? String(input.id) : ''
}
