import { expect, it } from 'vitest'
import { splitEventStoreByResource } from '../../../preact-scheduler/src/resource/membership'

it('preserves event order for every selected resource and the unassigned scope', () => {
  const keys = ['', 'a', 'b', '__proto__', 'constructor']
  for (const includeUnassigned of [true, false]) {
    for (let mask = 0; mask < 32; mask += 1) {
      const selected = new Set(keys.filter((_, i) => mask & (1 << i)))
      const defs = Object.create(null)
      const instances = Object.create(null)
      for (let i = 0; i < 32; i += 1) {
        defs[i] = { resourceIds: keys.filter((_, j) => i & (1 << j)) }
        instances['inst' + i] = { defId: 31 - i }
      }
      const split = splitEventStoreByResource({ defs, instances }, selected, includeUnassigned)
      expect(Object.getPrototypeOf(split)).toBeNull()
      for (const key of keys) {
        const wanted = Object.keys(instances).filter((id) => {
          const ids = defs[instances[id].defId].resourceIds
          return selected.has(key) && (ids.includes(key) || ((!key || includeUnassigned) && (!ids.length || ids.includes(''))))
        })
        expect(Object.keys(split[key]?.instances || {})).toEqual(wanted)
      }
    }
  }
})
