import { describe, expect, it } from 'vitest'
import { UniformAxis } from '../../../preact/src/fullgrid/axis'

describe('uniform track edges', () => {
  it('returns the next index at the midpoint of 14 equal slots', () => {
    const axis = new UniformAxis(14, 500 / 14)
    expect(axis.edge(7)).toBe(250)
    expect(axis.hit(250)).toEqual({ index: 7, fraction: 0 })
    expect(axis.hit(249.999999)?.index).toBe(6)
    expect(axis.hit(250.000001)?.index).toBe(7)
  })

  it.each([33.3, 0.1, 500 / 14, 1 / 7])('agrees with each committed edge for size %s', (size) => {
    const axis = new UniformAxis(120, size)
    for (let i = 0; i < axis.count; i += 1) {
      const edge = axis.edge(i)
      expect(axis.hit(edge)).toEqual({ index: i, fraction: 0 })
      if (i) {
        expect(axis.hit(edge - Number.EPSILON * edge)?.index).toBe(i - 1)
      }
    }
    expect(axis.hit(axis.edge(axis.count))).toBeNull()
  })

  it('leaves validity within the final slot to the caller', () => {
    const axis = new UniformAxis(3, 100)
    expect(axis.hit(275)).toEqual({ index: 2, fraction: 0.75 })
    for (const pixel of [-1, NaN, 300, Infinity]) {
      expect(axis.hit(pixel)).toBeNull()
    }
    expect(new UniformAxis(0, 10).hit(0)).toBeNull()
    expect(new UniformAxis(2, 0).hit(0)).toBeNull()
  })
})
