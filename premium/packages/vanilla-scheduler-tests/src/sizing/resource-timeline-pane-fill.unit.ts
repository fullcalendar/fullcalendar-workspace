import { describe, expect, it } from 'vitest'
import { computePaneFill as computePaneFillTuple } from '../../../preact-scheduler/src/resource-timeline/pane-fill'

// the result's fields by name, for readable expectations
function computePaneFill(...args: Parameters<typeof computePaneFillTuple>) {
  const [
    yFillTop, yFillBottom, yFillHeight, maxVScroll,
    spreadsheetBottomFiller, timelineBottomFiller, spreadsheetNeedsBottomFiller, timelineNeedsBottomFiller,
  ] = computePaneFillTuple(...args)

  return {
    yFillTop, yFillBottom, yFillHeight, maxVScroll,
    spreadsheetBottomFiller, timelineBottomFiller, spreadsheetNeedsBottomFiller, timelineNeedsBottomFiller,
  }
}

describe('ResourceTimeline pane fill', () => {
  describe('the vertical fill', () => {
    it('spans the rendered rows, and at least the viewport, when the body scrolls', () => {
      const fill = computePaneFill(true, false, [200, 500, 5], 2000, 600, 0, 0)

      expect(fill.yFillTop).toBe(200)
      expect(fill.yFillBottom).toBe(500)
      expect(fill.yFillHeight).toBe(600 - 200) // to the viewport's bottom, below the last row
    })

    it('spans to the last rendered row when it ends below the viewport', () => {
      const fill = computePaneFill(true, false, [200, 900, 5], 2000, 600, 0, 0)

      expect(fill.yFillHeight).toBe(900 - 200)
    })

    it('is open-ended until the viewport is measured', () => {
      const fill = computePaneFill(true, false, [0, 500, 0], 500, undefined, 0, 0)

      expect(fill.yFillHeight).toBeUndefined()
    })

    it('spans exactly the rendered rows with height auto', () => {
      const fill = computePaneFill(false, false, [100, 400, 2], 1000, 600, 0, 0) // taller than the viewport

      expect(fill.yFillTop).toBe(100)
      expect(fill.yFillHeight).toBe(300)
      expect(fill.maxVScroll).toBe(0)
    })

    it('is empty with no rows', () => {
      const fill = computePaneFill(false, false, undefined, 0, undefined, 0, 0)

      expect(fill.yFillTop).toBe(0)
      expect(fill.yFillHeight).toBe(0)
    })
  })

  describe('the max vertical scroll', () => {
    it('is the body\'s overflow when it scrolls', () => {
      expect(computePaneFill(true, false, [0, 900, 0], 900, 600, 0, 0).maxVScroll).toBe(300)
      expect(computePaneFill(true, false, [0, 400, 0], 400, 600, 0, 0).maxVScroll).toBe(0)
    })
  })

  describe('the bottom fillers', () => {
    it('make up the other pane\'s taller bottom scrollbar', () => {
      const fill = computePaneFill(true, false, [0, 900, 0], 900, 600, 0, 15)

      expect(fill.spreadsheetBottomFiller).toBe(15)
      expect(fill.timelineBottomFiller).toBe(0)
      expect(fill.spreadsheetNeedsBottomFiller).toBe(true)
      expect(fill.timelineNeedsBottomFiller).toBe(false) // it scrolls, and has no filler to make up
    })

    it('render in both panes when the body doesn\'t scroll and rows don\'t expand', () => {
      const fill = computePaneFill(true, false, [0, 400, 0], 400, 600, 0, 0)

      expect(fill.spreadsheetNeedsBottomFiller).toBe(true)
      expect(fill.timelineNeedsBottomFiller).toBe(true)
    })

    it('render only to make up a scrollbar when rows expand', () => {
      const fill = computePaneFill(true, true, [0, 400, 0], 400, 600, 0, 0)

      expect(fill.spreadsheetNeedsBottomFiller).toBe(false)
      expect(fill.timelineNeedsBottomFiller).toBe(false)
    })

    it('render under the time pane for the spreadsheet\'s taller scrollbar, when rows expand', () => {
      const fill = computePaneFill(true, true, [0, 400, 0], 400, 600, 15, 0)

      expect(fill.timelineBottomFiller).toBe(15)
      expect(fill.spreadsheetBottomFiller).toBe(0)
      expect(fill.timelineNeedsBottomFiller).toBe(true)
      expect(fill.spreadsheetNeedsBottomFiller).toBe(false)
    })
  })
})
