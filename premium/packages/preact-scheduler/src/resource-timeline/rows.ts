import { createEntityId, Group, GroupNode, ResourceNode } from '../resource/resource-hierarchy'
import { Resource } from '../resource/resource'
import { ResourceEntityExpansions } from '../resource/store/reducers/resource-entity-expansions'

/*
ResourceTimeline's rows. Rows are a flat list in visual order, and the only things with a height. A
group column's cell (a resourceColumn with `group`) is beside a run of rows: its top and height are
theirs. See planning/resource-rows-plan.md
*/

export const ROW_BORDER_WIDTH = 1

interface RowBase {
  key: string // createEntityId(entity)
  depth: number // rows it's nested under: the indent and aria-level
  index: number // among all rows, collapsed ones too: the aria row
  isExpanded: boolean
  hasChildren: boolean // collapsed ones too
}

export interface ResourceRow extends RowBase {
  entity: Resource
  resourceFields: any // see ResourceNode
}

// a resource group's header row
export interface GroupRow extends RowBase {
  entity: Group
  resourceFields?: undefined
}

export type Row = ResourceRow | GroupRow

export function isResourceRow(row: Row): row is ResourceRow {
  return Boolean(row.resourceFields)
}

// a group column's cell, beside the rows of its group
export interface GroupCell {
  group: Group
  key: string
  start: number // its first row, in `rows`
  end: number // after its last
  index: number // its first row's `index`
  rowSpan: number // among all rows, collapsed ones too: the aria row span
}

export interface RowModel {
  rows: Row[] // shown rows, in visual order
  groupCols: GroupCell[][] // by group column, each in row order. none when there are no rows
  indexByKey: Map<string, number> // a shown row's place in `rows`, or a group cell's first row's
  totalCnt: number // all rows, collapsed ones too
  hasNesting: boolean // some row has rows under it, shown or not
}

// a group column's cell in a table row: its group, from its first row, spanning its rows
export interface TableGroupColCell {
  group: Group
  rowSpan: number
}

/*
The tree's first `groupColCnt` levels are groups shown as columns. Every node under them is a row: a
resource's, or a deeper group's header. Visits rows under a collapsed row too, because they count in
`index`, `totalCnt` and `rowSpan`. They're left out of `rows`, unless `keepCollapsed` (print)
*/
export function buildRows(
  hierarchy: (GroupNode | ResourceNode)[],
  groupColCnt: number,
  expansions: ResourceEntityExpansions,
  expansionDefault: boolean,
  keepCollapsed = false,
): RowModel {
  const rows: Row[] = []
  const groupCols: GroupCell[][] = []
  const indexByKey = new Map<string, number>()
  let totalCnt = 0
  let hasNesting = false

  function walk(nodes: (GroupNode | ResourceNode)[], level: number, depth: number, isShown: boolean): void {
    for (const node of nodes) {
      const { entity, children } = node
      const key = createEntityId(entity)

      if (level < groupColCnt) {
        const cell: GroupCell = { group: entity as Group, key, start: rows.length, end: 0, index: totalCnt, rowSpan: 0 }

        ;(groupCols[level] ||= []).push(cell)
        indexByKey.set(key, cell.start)
        walk(children, level + 1, depth, isShown)
        cell.end = rows.length
        cell.rowSpan = totalCnt - cell.index
      } else {
        const isExpanded = expansions[key] ?? expansionDefault
        const hasChildren = children.length > 0

        if (isShown) {
          indexByKey.set(key, rows.length)
          rows.push({
            entity,
            key,
            resourceFields: (node as ResourceNode).resourceFields,
            depth,
            index: totalCnt,
            isExpanded,
            hasChildren,
          } as Row)
        }

        totalCnt += 1
        hasNesting ||= hasChildren
        walk(children, level + 1, depth + 1, isShown && (isExpanded || keepCollapsed))
      }
    }
  }

  walk(hierarchy, 0, 0, true)

  return { rows, groupCols, indexByKey, totalCnt, hasNesting }
}

/*
Each row's height and top, and the height of them all, with a border between rows.
- A row is as tall as `getHeight` says.
- A group cell taller than its rows grows its resource rows, equally. Innermost columns first.
- If the total is less than `minTotal` (expandRows), every resource row grows, equally.
Group rows never grow. `top` is the first row's (the scroll slack), and isn't in the total
*/
export function computeRowGeometry(
  { rows, groupCols }: RowModel,
  getHeight: (key: string) => number,
  minTotal: number | undefined,
  top: number,
): [heights: number[], tops: number[], total: number] {
  const rowCnt = rows.length
  const heights = rows.map((row) => getHeight(row.key) || 0)
  // For adding up. Sharing puts fractions in `heights`, which don't add back up exactly, so where a
  // group cell grew its rows, its own height stands in for theirs: at its first row, with 0 for the rest
  const sizes = heights.slice()
  const tops: number[] = []

  function growResourceRows(start: number, end: number, amount: number): void {
    let resourceCnt = 0

    for (let i = start; i < end; i += 1) {
      if (isResourceRow(rows[i])) {
        resourceCnt += 1
      }
    }
    for (let i = start; i < end; i += 1) {
      if (isResourceRow(rows[i])) {
        heights[i] += amount / resourceCnt
      }
    }
  }

  for (let colIndex = groupCols.length - 1; colIndex >= 0; colIndex -= 1) {
    for (const { key, start, end } of groupCols[colIndex]) {
      const cellSize = (getHeight(key) || 0) - ROW_BORDER_WIDTH * (end - start - 1) // without its rows' borders
      let rowsSize = 0

      for (let i = start; i < end; i += 1) {
        rowsSize += sizes[i]
      }
      if (cellSize > rowsSize) {
        growResourceRows(start, end, cellSize - rowsSize)
        sizes.fill(0, start, end)
        sizes[start] = cellSize
      }
    }
  }

  let total = rowCnt ? ROW_BORDER_WIDTH * (rowCnt - 1) : 0

  for (const size of sizes) {
    total += size
  }
  // the floor even when no row can grow, like an empty body's
  if (minTotal != null && minTotal > total) {
    growResourceRows(0, rowCnt, minTotal - total)
    total = minTotal
  }

  for (const height of heights) {
    tops.push(top)
    top += height + ROW_BORDER_WIDTH
  }

  return [heights, tops, total]
}

/*
The row at a y coordinate: the first whose bottom is below it, so the border under a row is the next
row's. -1 when below every row. A bottom is a sum of fractions when rows share a height, and can come
out a hair over, so a y that close to it counts as at it
*/
export function findRowAt(heights: number[], tops: number[], y: number): number {
  for (let i = 0; i < tops.length; i += 1) {
    if (tops[i] + heights[i] - y > 1e-6) {
      return i
    }
  }

  return -1
}

/*
The group columns' cells, per row, for a table of the first `rowCnt` rows: each cell in its first row,
its row span cut at the last row, so it never extends past a rendered row
*/
export function buildTableGroupColCells(
  groupCols: GroupCell[][],
  rowCnt: number,
): (TableGroupColCell | null)[][] {
  const rowCells: (TableGroupColCell | null)[][] = []

  for (let rowIndex = 0; rowIndex < rowCnt; rowIndex += 1) {
    rowCells.push(groupCols.map(() => null))
  }

  groupCols.forEach((cells, colIndex) => {
    for (const cell of cells) {
      if (cell.start < rowCnt) {
        rowCells[cell.start][colIndex] = {
          group: cell.group,
          rowSpan: Math.min(cell.end, rowCnt) - cell.start,
        }
      }
    }
  })

  return rowCells
}
