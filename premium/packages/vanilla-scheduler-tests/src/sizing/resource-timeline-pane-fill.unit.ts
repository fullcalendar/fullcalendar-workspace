import { describe, expect, it } from 'vitest'
import { computePaneFill as computePaneFillTuple } from '../../../preact-scheduler/src/resource-timeline/pane-fill'

// the result's fields by name, for readable expectations
function computePaneFill(...args: Parameters<typeof computePaneFillTuple>) {
  const [yFillTop, yFillHeight, maxVScroll] = computePaneFillTuple(...args)

  return { yFillTop, yFillHeight, maxVScroll }
}

describe('ResourceTimeline pane fill', () => {
  describe('the vertical fill', () => {
    it('spans the rendered rows, and at least the viewport, when the body scrolls', () => {
      const fill = computePaneFill(true, [200, 500, 5], 2000, 600)

      expect(fill.yFillTop).toBe(200)
      expect(fill.yFillHeight).toBe(600 - 200) // to the viewport's bottom, below the last row
    })

    it('spans to the last rendered row when it ends below the viewport', () => {
      const fill = computePaneFill(true, [200, 900, 5], 2000, 600)

      expect(fill.yFillHeight).toBe(900 - 200)
    })

    it('is open-ended until the viewport is measured', () => {
      const fill = computePaneFill(true, [0, 500, 0], 500, undefined)

      expect(fill.yFillHeight).toBeUndefined()
    })

    it('spans exactly the rendered rows with height auto', () => {
      const fill = computePaneFill(false, [100, 400, 2], 1000, 600) // taller than the viewport

      expect(fill.yFillTop).toBe(100)
      expect(fill.yFillHeight).toBe(300)
      expect(fill.maxVScroll).toBe(0)
    })

    it('is empty with no rows', () => {
      const fill = computePaneFill(false, undefined, 0, undefined)

      expect(fill.yFillTop).toBe(0)
      expect(fill.yFillHeight).toBe(0)
    })
  })

  describe('the max vertical scroll', () => {
    it('is the body\'s overflow when it scrolls', () => {
      expect(computePaneFill(true, [0, 900, 0], 900, 600).maxVScroll).toBe(300)
      expect(computePaneFill(true, [0, 400, 0], 400, 600).maxVScroll).toBe(0)
    })
  })
})
