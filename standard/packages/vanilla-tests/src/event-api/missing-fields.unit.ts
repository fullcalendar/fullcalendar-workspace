import { expect, it, vi } from 'vitest'
import { parseDragMeta } from '../../../preact/src/interactions/drag-meta'
import { refineProps } from '../../../preact/src/options/refine'

it('skips plugin refiners for absent values and keeps the input object check', () => {
  const room = vi.fn(String)
  for (const value of [undefined, null]) {
    expect(refineProps({ room: value }, { room })).toEqual({ refined: {}, extra: {} })
  }
  expect(room).not.toHaveBeenCalled()
  expect(() => refineProps('a' as any, { room })).toThrow()
})

it.each([null, undefined, false])('reads create exactly once for %j', (value) => {
  let reads = 0
  expect(parseDragMeta({ get create() {
    reads += 1
    return value as boolean
  } }).create).toBe(value !== false)
  expect(reads).toBe(1)
})
