import { buildTableGroupColCells } from '@fullcalendar/preact/fullgrid/tree'
import { computeRowGeometry } from '../../../../../standard/packages/preact/src/fullgrid/rows'
import { findRowAt } from '../../../../../standard/packages/preact/src/fullgrid/findRowAt'
import { describe, expect, it } from 'vitest'
import { parseFieldSpecs } from '@fullcalendar/preact/protected-api'
import { buildResourceHierarchy } from '../../../preact-scheduler/src/resource/resource-hierarchy'
import {
  buildRows,
  isResourceRow,
  type RowModel,
} from '../../../preact-scheduler/src/resource-timeline/rows'

type Fields = { id: string, parentId?: string, [prop: string]: any }

const BUILDING_AND_FLOOR = [{ field: 'building' }, { field: 'floor' }]

// group specs that are all columns, or (asColumns false) all header rows
function buildModel(
  inputs: Fields[],
  groupSpecs: any[] = [],
  asColumns = true,
  expansions: { [key: string]: boolean } = {},
  keepCollapsed = false,
): RowModel {
  const store: any = {}

  for (const { id, parentId = '', ...extendedProps } of inputs) {
    store[id] = { id, parentId, title: '', businessHours: null, ui: {}, extendedProps }
  }

  return buildRows(
    buildResourceHierarchy(store, parseFieldSpecs('id'), groupSpecs),
    asColumns ? groupSpecs.length : 0,
    expansions,
    true,
    keepCollapsed,
  )
}

// a row as 'key@index', indented by depth with dots
function summarizeRows(model: RowModel): string[] {
  return model.rows.map((row) => '.'.repeat(row.depth) + (isResourceRow(row) ? row.entity.id : row.key) + '@' + row.index)
}

function summarizeCells(model: RowModel) {
  return model.groupCols.map((cells) => cells.map((cell) => [cell.group.value, cell.start, cell.end, cell.index, cell.rowSpan]))
}

const groupKey = (...path: [string, any][]) => 'g:' + JSON.stringify(path)

const FOUR_ROOMS = [
  { id: 'r1', building: 'A', floor: 1 },
  { id: 'r2', building: 'A', floor: 1 },
  { id: 'r3', building: 'A', floor: 2 },
  { id: 'r4', building: 'B', floor: 1 },
]
const A = groupKey(['building', 'A'])
const A1 = groupKey(['building', 'A'], ['floor', 1])

describe('ResourceTimeline rows', () => {
  describe('buildRows', () => {
    it('separates missing, null, and a resource named after a group through reorder', () => {
      const name = groupKey(['wing', null])
      const inputs = [{ id: name, wing: null }, { id: 'child', parentId: name }, { id: 'missing' }]
      for (const order of [inputs, [...inputs].reverse()]) {
        const model = buildModel(order, [{ field: 'wing', order: 1 }], false, { ['r:' + name]: false })
        expect(model.indexByKey.size).toBe(4)
        expect(model.indexByKey.has(name)).toBe(true)
        expect(model.indexByKey.has('r:child')).toBe(false)
        expect(model.rows.filter(row => !isResourceRow(row)).every(row => row.isExpanded)).toBe(true)
      }
    })

    it('omits an orphan group header at a print cutoff', () => {
      const store = Object.fromEntries(FOUR_ROOMS.map(room => [room.id, { ...room, extendedProps: room }]))
      const hierarchy = buildResourceHierarchy(store as any, [], [{ field: 'building' }])
      const model = buildRows(hierarchy, 0, {}, true, true, 5)
      expect(model.rows).toHaveLength(4)
      expect(model.indexByKey.has(groupKey(['building', 'B']))).toBe(false)
      expect(buildRows(hierarchy, 0, {}, true, true, 6).rows).toHaveLength(6)
    })

    it('clamps print spans and omits groups beyond the limit', () => {
      const store = Object.fromEntries(FOUR_ROOMS.map(room => [room.id, { ...room, extendedProps: room }]))
      const hierarchy = buildResourceHierarchy(store as any, [], BUILDING_AND_FLOOR)
      const model = buildRows(hierarchy, 2, {}, true, true, 1)
      expect(summarizeCells(model)).toEqual([[['A', 0, 1, 0, 3]], [[1, 0, 1, 0, 2]]])
      expect(model.totalCnt).toBe(4)
    })

    it('lists resources in order, with nothing else', () => {
      const model = buildModel([{ id: 'b' }, { id: 'a' }])

      expect(summarizeRows(model)).toEqual(['a@0', 'b@1'])
      expect(model.groupCols).toEqual([])
      expect(model.totalCnt).toBe(2)
      expect(model.hasNesting).toBe(false)
      expect(model.rows[0].resourceFields.id).toBe('a')
      expect([...model.indexByKey]).toEqual([['r:a', 0], ['r:b', 1]])
    })

    it('is empty for no resources, group columns or not', () => {
      expect(buildModel([], BUILDING_AND_FLOOR)).toEqual({
        rows: [], groupCols: [], indexByKey: new Map(), totalCnt: 0, hasNesting: false,
      })
    })

    const NESTED = [
      { id: 'a' },
      { id: 'a1', parentId: 'a' },
      { id: 'a1x', parentId: 'a1' },
      { id: 'a2', parentId: 'a' },
      { id: 'b' },
    ]

    it('nests rows under their parent', () => {
      const model = buildModel(NESTED)

      expect(summarizeRows(model)).toEqual(['a@0', '.a1@1', '..a1x@2', '.a2@3', 'b@4'])
      expect(model.rows.map((row) => row.hasChildren)).toEqual([true, true, false, false, false])
      expect(model.rows.map((row) => row.isExpanded)).toEqual([true, true, true, true, true])
      expect(model.hasNesting).toBe(true)
    })

    it('leaves out the rows under a collapsed row, and still counts them', () => {
      const model = buildModel(NESTED, [], true, { 'r:a1': false })

      expect(summarizeRows(model)).toEqual(['a@0', '.a1@1', '.a2@3', 'b@4'])
      expect(model.rows[1].isExpanded).toBe(false)
      expect(model.rows[1].hasChildren).toBe(true)
      expect(model.totalCnt).toBe(5)
      expect(model.indexByKey.get('r:a2')).toBe(2)
      expect(model.indexByKey.has('r:a1x')).toBe(false)
    })

    it('leaves out every row under a collapsed ancestor, expanded or not', () => {
      const model = buildModel(NESTED, [], true, { 'r:a': false, 'r:a1': true })

      expect(summarizeRows(model)).toEqual(['a@0', 'b@4'])
      expect(model.hasNesting).toBe(true)
    })

    it('counts a collapsed last row\'s children', () => {
      const model = buildModel([{ id: 'a' }, { id: 'b' }, { id: 'b1', parentId: 'b' }], [], true, { 'r:b': false })

      expect(summarizeRows(model)).toEqual(['a@0', 'b@1'])
      expect(model.totalCnt).toBe(3)
    })

    it('keeps collapsed rows for print, without expanding them', () => {
      const model = buildModel(NESTED, [], true, { 'r:a': false }, /* keepCollapsed = */ true)

      expect(summarizeRows(model)).toEqual(['a@0', '.a1@1', '..a1x@2', '.a2@3', 'b@4'])
      expect(model.rows[0].isExpanded).toBe(false)
    })

    it('uses the default for rows without an expansion', () => {
      const hierarchy = buildResourceHierarchy(
        { a: { id: 'a', parentId: '' }, a1: { id: 'a1', parentId: 'a' } } as any,
        [],
      )

      expect(buildRows(hierarchy, 0, {}, false).rows.map((row) => row.key)).toEqual(['r:a'])
      expect(buildRows(hierarchy, 0, { 'r:a': true }, false).rows.map((row) => row.key)).toEqual(['r:a', 'r:a1'])
    })

    it('gives a row group a header row, with its resources under it', () => {
      const model = buildModel(FOUR_ROOMS, [{ field: 'building' }], /* asColumns = */ false)
      const B = groupKey(['building', 'B'])

      expect(summarizeRows(model)).toEqual([A + '@0', '.r1@1', '.r2@2', '.r3@3', B + '@4', '.r4@5'])
      expect(model.rows.map(isResourceRow)).toEqual([false, true, true, true, false, true])
      expect(model.rows[0].hasChildren).toBe(true)
      expect(model.groupCols).toEqual([])
      expect(model.hasNesting).toBe(true)
    })

    it('collapses a row group', () => {
      const model = buildModel(FOUR_ROOMS, [{ field: 'building' }], false, { [A]: false })

      expect(model.rows.map((row) => row.index)).toEqual([0, 4, 5])
      expect(model.rows[0].isExpanded).toBe(false)
      expect(model.totalCnt).toBe(6)
    })

    it('gives group columns cells that span their rows, and no rows of their own', () => {
      const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)

      expect(summarizeRows(model)).toEqual(['r1@0', 'r2@1', 'r3@2', 'r4@3'])
      expect(summarizeCells(model)).toEqual([
        [['A', 0, 3, 0, 3], ['B', 3, 4, 3, 1]],
        [[1, 0, 2, 0, 2], [2, 2, 3, 2, 1], [1, 3, 4, 3, 1]],
      ])
      expect(model.groupCols[1].map((cell) => cell.key)).toEqual([
        A1,
        groupKey(['building', 'A'], ['floor', 2]),
        groupKey(['building', 'B'], ['floor', 1]),
      ])
      expect(model.hasNesting).toBe(false) // an expander column isn't needed
      expect(model.totalCnt).toBe(4)
    })

    it('maps a group cell\'s key to its first row', () => {
      const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)

      expect(model.indexByKey.get(A)).toBe(0)
      expect(model.indexByKey.get(groupKey(['building', 'A'], ['floor', 2]))).toBe(2)
      expect(model.indexByKey.get('r:r4')).toBe(3)
    })

    it('counts collapsed rows in a group cell\'s row span, not in its span of shown rows', () => {
      const model = buildModel([
        { id: 'p', building: 'A' },
        { id: 'p1', parentId: 'p' },
        { id: 'p1x', parentId: 'p1' },
        { id: 'q', building: 'B' },
      ], [{ field: 'building' }], true, { 'r:p': false })

      expect(summarizeRows(model)).toEqual(['p@0', 'q@3'])
      expect(summarizeCells(model)).toEqual([[['A', 0, 1, 0, 3], ['B', 1, 2, 3, 1]]])
      // where B's first row is among the shown rows, not among all rows
      expect(model.indexByKey.get(groupKey(['building', 'B']))).toBe(1)
      expect(model.totalCnt).toBe(4)
      expect(model.hasNesting).toBe(true)
    })
  })

  describe('computeRowGeometry', () => {
    // each key's height, or 20
    function computeGeometry(
      model: RowModel,
      ownHeights: { [key: string]: number } = {},
      minTotal?: number,
      top = 0,
    ) {
      const [heights, tops, total] = computeRowGeometry(model, (key) => ownHeights[key.replace(/^r:/, '')] ?? 20, minTotal, top, isResourceRow, 1)

      return { heights, tops, total }
    }

    function getCellExtents(model: RowModel, heights: number[], tops: number[]): [top: number, height: number][][] {
      return model.groupCols.map((cells) => cells.map((cell) => (
        [tops[cell.start], tops[cell.end - 1] + heights[cell.end - 1] - tops[cell.start]]
      )))
    }

    it('stacks rows with a border between them', () => {
      expect(computeGeometry(buildModel([{ id: 'a' }, { id: 'b' }, { id: 'c' }]), { b: 30.5 })).toEqual({
        heights: [20, 30.5, 20],
        tops: [0, 21, 52.5],
        total: 72.5,
      })
    })

    it('starts at the given top, which isn\'t in the total', () => {
      expect(computeGeometry(buildModel([{ id: 'a' }, { id: 'b' }]), {}, undefined, -7)).toEqual({
        heights: [20, 20],
        tops: [-7, 14],
        total: 41,
      })
    })

    it('is empty for no rows', () => {
      expect(computeGeometry(buildModel([]))).toEqual({ heights: [], tops: [], total: 0 })
    })

    it('takes a missing height as zero, a group cell\'s too', () => {
      const model = buildModel([{ id: 'a', g: 1 }, { id: 'b', g: 1 }, { id: 'c', g: 2 }, { id: 'd', g: 2 }], [{ field: 'g' }])
      const ownHeights: { [key: string]: any } = { a: 20, b: 0, c: NaN, d: undefined }
      const [heights, tops, total] = computeRowGeometry(model, (key) => ownHeights[key.replace(/^r:/, '')], undefined, -20, isResourceRow, 1)

      expect({ heights, tops, total }).toEqual({ heights: [20, 0, 0, 0], tops: [-20, 1, 2, 3], total: 23 })
      expect([0, 1, 2, 3].map((y) => findRowAt(heights, tops, y))).toEqual([1, 2, 3, -1])
    })

    describe('with a minimum total (expandRows)', () => {
      it('grows resource rows equally, to exactly the minimum', () => {
        expect(computeGeometry(buildModel([{ id: 'a' }, { id: 'b' }]), { b: 30 }, 101)).toEqual({
          heights: [45, 55],
          tops: [0, 46],
          total: 101,
        })
      })

      it('gives exactly the minimum when the shares are fractions', () => {
        const { heights, total } = computeGeometry(buildModel([{ id: 'a' }, { id: 'b' }, { id: 'c' }]), {}, 100)

        expect(total).toBe(100)
        expect(heights[0]).toBeCloseTo(98 / 3, 10)
      })

      it('changes nothing when the rows are already that tall', () => {
        const model = buildModel([{ id: 'a' }, { id: 'b' }])

        expect(computeGeometry(model, {}, 41)).toEqual(computeGeometry(model))
        expect(computeGeometry(model, {}, 30)).toEqual(computeGeometry(model))
      })

      it('grows resources and not their group\'s header row', () => {
        const model = buildModel(FOUR_ROOMS.slice(0, 2), [{ field: 'building' }], /* asColumns = */ false)

        expect(computeGeometry(model, {}, 82).heights).toEqual([20, 30, 30])
      })

      it('is the minimum when no row can grow', () => {
        const model = buildModel(FOUR_ROOMS, [{ field: 'building' }], false, {
          [A]: false,
          [groupKey(['building', 'B'])]: false,
        })

        expect(computeGeometry(model, {}, 100)).toEqual({ heights: [20, 20], tops: [0, 21], total: 100 })
        expect(computeGeometry(buildModel([]), {}, 100)).toEqual({ heights: [], tops: [], total: 100 })
      })
    })

    describe('with group columns', () => {
      it('leaves rows alone under cells that are no taller than them', () => {
        const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)

        // building A's rows are 20 + 1 + 20 + 1 + 20
        expect(computeGeometry(model, { [A]: 62 })).toEqual({
          heights: [20, 20, 20, 20],
          tops: [0, 21, 42, 63],
          total: 83,
        })
      })

      it('grows a tall cell\'s rows equally', () => {
        const model = buildModel(FOUR_ROOMS, [{ field: 'building' }])

        expect(computeGeometry(model, { [A]: 92 })).toEqual({
          heights: [30, 30, 30, 20],
          tops: [0, 31, 62, 93],
          total: 113,
        })
      })

      it('grows for an inner cell first, then for what an outer cell still lacks', () => {
        const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)
        // floor 1 of A needs 61: its two rows become 30. A then has 30 + 1 + 30 + 1 + 20 = 82 of the
        // 112 it needs, and its three rows share the other 30
        const { heights, tops, total } = computeGeometry(model, { [A1]: 61, [A]: 112 })

        expect(heights).toEqual([40, 40, 30, 20])
        expect(total).toBe(133)
        expect(getCellExtents(model, heights, tops)).toEqual([
          [[0, 112], [113, 20]],
          [[0, 81], [82, 30], [113, 20]],
        ])
      })

      it('makes every cell as tall as its rows when rows expand', () => {
        const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)
        const { heights, tops, total } = computeGeometry(model, {}, 583)

        expect(heights).toEqual([145, 145, 145, 145])
        expect(total).toBe(583)
        expect(getCellExtents(model, heights, tops)).toEqual([
          [[0, 437], [438, 145]],
          [[0, 291], [292, 145], [438, 145]],
        ])
      })

      const B = groupKey(['building', 'B'])

      it('adds up to exactly a tall cell\'s height, though its rows\' shares are fractions', () => {
        const model = buildModel(FOUR_ROOMS, [{ field: 'building' }])
        const ownHeights = { r1: 18, r2: 18, r3: 18, r4: 18, [A]: 106, [B]: 18 }

        // 106 + 1 + 18. the rows themselves add up to 125.00000000000001
        expect(computeGeometry(model, ownHeights).total).toBe(125)
        expect(computeGeometry(model, ownHeights, 125).total).toBe(125)
        expect(computeGeometry(model, ownHeights, 125).heights).toEqual(computeGeometry(model, ownHeights).heights)
      })

      // such heights come from a zoomed page
      it.each([16.02, 16.23])('adds up to exactly a tall cell\'s height when its rows are %d tall', (rowHeight) => {
        const model = buildModel(FOUR_ROOMS.filter((room) => room.id !== 'r3'), [{ field: 'building' }])
        const ownHeights = { r1: rowHeight, r2: rowHeight, r4: 20, [A]: 144, [B]: 20 }
        const { heights, total } = computeGeometry(model, ownHeights)

        expect(heights).toEqual([71.5, 71.5, 20])
        expect(total).toBe(165) // 144 + 1 + 20
        expect(computeGeometry(model, ownHeights, 165)).toEqual(computeGeometry(model, ownHeights))
      })

      it('adds up to exactly an outer cell\'s height, over inner cells that grew their rows', () => {
        const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)
        const ownHeights = { r1: 16.02, r2: 16.02, r3: 16.02, r4: 20, [A1]: 51.3, [A]: 200.7, [B]: 20 }

        expect(computeGeometry(model, ownHeights).total).toBe(200.7 + 1 + 20)
      })
    })
  })

  describe('findRowAt', () => {
    const heights = [20, 30, 20]
    const tops = [5, 26, 57]

    it.each([
      [0, 0], // above the first row
      [5, 0],
      [24.9, 0],
      [25, 1], // a row's border is the next row's
      [26, 1],
      [55.9, 1],
      [56, 2],
      [76.9, 2],
      [77, -1],
      [500, -1],
    ])('at %d is row %d', (y, expected) => {
      expect(findRowAt(heights, tops, y)).toBe(expected)
    })

    it('finds no row when there are none', () => {
      expect(findRowAt([], [], 0)).toBe(-1)
    })

    it('gives the border under a row to the next row, though the row\'s bottom is a fraction over it', () => {
      const model = buildModel(FOUR_ROOMS, [{ field: 'building' }])
      const ownHeights: { [key: string]: number } = { [A]: 106 }

      for (const top of [0, -7]) {
        const [sharedHeights, sharedTops] = computeRowGeometry(model, (key) => ownHeights[key.replace(/^r:/, '')] ?? 18, 125, top, isResourceRow, 1)

        // building A's last row ends at 106.00000000000001
        expect(sharedTops[2] + sharedHeights[2] - top).toBeGreaterThan(106)
        expect([105.99, 106, 107, 125].map((y) => findRowAt(sharedHeights, sharedTops, y + top))).toEqual([2, 3, 3, -1])
      }
    })

    it('finds the row beside a stretched group cell', () => {
      const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)
      const [stretchedHeights, stretchedTops] = computeRowGeometry(model, () => 18, 583, 0, isResourceRow, 1)

      expect([72, 218, 364, 510].map((y) => findRowAt(stretchedHeights, stretchedTops, y))).toEqual([0, 1, 2, 3])
    })
  })

  describe('buildTableGroupColCells', () => {
    const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)
    const summarize = (rowCnt: number) => buildTableGroupColCells(model.groupCols, rowCnt)
      .map((cells) => cells.map((cell) => cell && [cell.group.value, cell.rowSpan]))

    it('puts each cell in its first row', () => {
      expect(summarize(4)).toEqual([
        [['A', 3], [1, 2]],
        [null, null],
        [null, [2, 1]],
        [['B', 1], [1, 1]],
      ])
    })

    it('cuts row spans at the last row, and leaves out cells that start after it', () => {
      expect(summarize(2)).toEqual([
        [['A', 2], [1, 2]],
        [null, null],
      ])
      expect(summarize(1)).toEqual([
        [['A', 1], [1, 1]],
      ])
      expect(summarize(0)).toEqual([])
    })
  })
})
