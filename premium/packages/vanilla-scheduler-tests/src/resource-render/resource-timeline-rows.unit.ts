import { describe, expect, it } from 'vitest'
import { parseFieldSpecs } from '@fullcalendar/preact/protected-api'
import { buildResourceHierarchy } from '../../../preact-scheduler/src/resource/resource-hierarchy'
import {
  buildRowModel,
  findLastRow,
  isResourceRow,
  type Row,
  type RowModel,
} from '../../../preact-scheduler/src/resource-timeline/rows'

type Fields = { id: string, parentId?: string, [prop: string]: any }

const BUILDING_AND_FLOOR = [{ field: 'building' }, { field: 'floor' }]

// group specs that are all columns, or (asColumns false) all header rows
function buildModel(
  inputs: Fields[],
  groupSpecs: any[] = [],
  asColumns = true,
  maxRows?: number,
): RowModel {
  const store: any = {}

  for (const { id, parentId = '', ...extendedProps } of inputs) {
    store[id] = { id, parentId, title: '', businessHours: null, ui: {}, extendedProps }
  }

  return buildRowModel(
    buildResourceHierarchy(store, parseFieldSpecs('id'), groupSpecs),
    asColumns ? groupSpecs.length : 0,
    maxRows,
  )
}

// each row's key, indented by depth with dots
function summarizeRows(rows: Row[], depth = 0): string[] {
  return rows.flatMap((row) => ['.'.repeat(depth) + row.key, ...summarizeRows(row.children, depth + 1)])
}

const groupKey = (...path: [string, any][]) => JSON.stringify(path)

const FOUR_ROOMS = [
  { id: 'r1', building: 'A', floor: 1 },
  { id: 'r2', building: 'A', floor: 1 },
  { id: 'r3', building: 'A', floor: 2 },
  { id: 'r4', building: 'B', floor: 1 },
]
const NESTED = [
  { id: 'a' },
  { id: 'a1', parentId: 'a' },
  { id: 'a1x', parentId: 'a1' },
  { id: 'a2', parentId: 'a' },
  { id: 'b' },
]
const A = groupKey(['building', 'A'])
const B = groupKey(['building', 'B'])

describe('ResourceTimeline rows', () => {
  describe('buildRowModel', () => {
    it('lists resources in order, with nothing else', () => {
      const model = buildModel([{ id: 'b' }, { id: 'a' }])

      expect(summarizeRows(model.rows)).toEqual(['a', 'b'])
      expect(model.rows.map((row) => row.groups)).toEqual([[], []])
      expect(model.hasNesting).toBe(false)
      expect(model.rows[0].resourceFields.id).toBe('a')
      expect(model.byKey.get('b')).toBe(model.rows[1])
    })

    it('is empty for no resources, group columns or not', () => {
      expect(buildModel([], BUILDING_AND_FLOOR)).toEqual({
        rows: [], byKey: new Map(), hasNesting: false, isTruncated: false,
      })
    })

    it('nests rows under their parent', () => {
      const model = buildModel(NESTED)

      expect(summarizeRows(model.rows)).toEqual(['a', '.a1', '..a1x', '.a2', 'b'])
      expect([...model.byKey.keys()]).toEqual(['a', 'a1', 'a1x', 'a2', 'b'])
      expect(model.hasNesting).toBe(true)
    })

    it('gives a row group a header row, with its resources under it', () => {
      const model = buildModel(FOUR_ROOMS, [{ field: 'building' }], /* asColumns = */ false)

      expect(summarizeRows(model.rows)).toEqual([A, '.r1', '.r2', '.r3', B, '.r4'])
      expect([...model.byKey.values()].map(isResourceRow)).toEqual([false, true, true, true, false, true])
      expect(model.hasNesting).toBe(true)
    })

    it('gives rows their groups for group columns, which have no rows of their own', () => {
      const model = buildModel(FOUR_ROOMS, BUILDING_AND_FLOOR)

      expect(summarizeRows(model.rows)).toEqual(['r1', 'r2', 'r3', 'r4'])
      expect(model.rows.map((row) => row.groups.map((cell) => cell.key))).toEqual([
        [A, groupKey(['building', 'A'], ['floor', 1])],
        [A, groupKey(['building', 'A'], ['floor', 1])],
        [A, groupKey(['building', 'A'], ['floor', 2])],
        [B, groupKey(['building', 'B'], ['floor', 1])],
      ])
      expect(model.rows[2].groups.map((cell) => cell.group.value)).toEqual(['A', 2])
      expect(model.hasNesting).toBe(false) // an expander column isn't needed
    })

    it('gives rows under a resource its groups', () => {
      const model = buildModel([
        { id: 'p', building: 'A' },
        { id: 'p1', parentId: 'p' },
      ], [{ field: 'building' }])

      expect(model.byKey.get('p1')!.groups).toEqual(model.byKey.get('p')!.groups)
      expect(model.hasNesting).toBe(true)
    })

    it('stops at a maximum, in visual order', () => {
      expect(summarizeRows(buildModel(NESTED, [], true, 3).rows)).toEqual(['a', '.a1', '..a1x'])
      expect(buildModel(NESTED, [], true, 3).isTruncated).toBe(true)
      expect(buildModel(NESTED, [], true, 5).isTruncated).toBe(false)
      expect(summarizeRows(buildModel(FOUR_ROOMS, [{ field: 'building' }], true, 2).rows)).toEqual(['r1', 'r2'])
    })
  })

  describe('findLastRow', () => {
    const NESTED_LAST = [...NESTED, { id: 'b1', parentId: 'b' }, { id: 'b1x', parentId: 'b1' }]

    it('is the last one that shows', () => {
      const { rows } = buildModel(NESTED_LAST)

      expect(findLastRow(rows, {}, true)!.key).toBe('b1x')
      expect(findLastRow(rows, { b1: false }, true)!.key).toBe('b1')
      expect(findLastRow(rows, { b1: true }, false)!.key).toBe('b')
    })

    it('is none without rows', () => {
      expect(findLastRow([], {}, true)).toBe(undefined)
    })
  })
})
