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
