import { EventDef, EventDefHash } from '../events/event-def'
import { DayTableLane, isDefInLane } from './keying'

/*
Which keys each current def belongs to (per store), and which keys have defs in a lane. A key's event
UI bases don't depend on its defs: they're the view's, plus the key's UI (see getBasesByKey)
*/

export function buildDefKeys(
  defs: EventDefHash,
  keysForEventDef: (def: EventDef) => string[],
): { [defId: string]: string[] } {
  let defKeys: { [defId: string]: string[] } = {}

  for (let defId in defs) {
    defKeys[defId] = keysForEventDef(defs[defId])
  }

  return defKeys
}

// the keys with at least one def in the lane
export function buildLaneKeysWithDefs(
  defs: EventDefHash,
  defKeys: { [defId: string]: string[] },
  lane: DayTableLane,
): { [key: string]: true } {
  let keysWithDefs: { [key: string]: true } = {}

  for (let defId in defs) {
    if (isDefInLane(defs[defId], lane)) {
      for (let key of defKeys[defId]) {
        keysWithDefs[key] = true
      }
    }
  }

  return keysWithDefs
}
