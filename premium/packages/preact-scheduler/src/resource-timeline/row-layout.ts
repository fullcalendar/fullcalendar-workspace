import { Group, GenericNode, ResourceNode, GroupNode, createGroupId } from '../resource/resource-hierarchy'
import { Resource } from '../resource/resource'
import { ResourceEntityExpansions } from '../resource/store/reducers/resource-entity-expansions'

/*
TODO: rename `pooledHeight` to just isVerticalGroup or something
*/

export interface GenericLayout<Entity> {
  rowIndex: number // visible or not
  visibleIndex: number // just for rows
  entity: Entity
  pooledHeight?: boolean // default: false
  children: GenericLayout<Entity>[]
}

export interface ResourceRowLayout { // specific GenericLayout
  rowIndex: number // is 0-based
  visibleIndex: number // just for rows
  entity: Resource
  pooledHeight?: boolean // should NOT be defined!
  resourceFields: any
  isExpanded: boolean
  hasChildren: boolean // if has *any* children
  indent: number
  depth: number // TODO: converge with indent
  rowDepth: number
  children: ResourceRowLayout[] // only *visible* children
}

export interface GroupRowLayout { // specific GenericLayout
  rowIndex: number // is 0-based
  visibleIndex: number // just for rows
  entity: Group
  pooledHeight: false
  isExpanded: boolean
  hasChildren: boolean // if has *any* children
  indent: number
  depth: number // TODO: converge with indent
  rowDepth: number
  children: (ResourceRowLayout | GroupRowLayout | GroupCellLayout)[]
}

export interface GroupCellLayout { // specific GenericLayout
  rowIndex: number // is 0-based
  visibleIndex: number // just for rows
  rowSpan: number
  entity: Group
  pooledHeight: true
  children: (ResourceRowLayout | GroupCellLayout)[]
}

export type RowLayout = ResourceRowLayout | GroupRowLayout

// a group column's cell in a table row: its group, from its first row, spanning its rows
export interface TableGroupColCell {
  group: Group
  rowSpan: number
}

/*
A "layout" wraps the resource/group entity with presentation information (indent, isExpanded, etc)
Creates a layout hierarchy (`layouts`) and flattened projections of the rows and the group columns.
Filters away not-expanded nodes, unless `keepCollapsed` (print shows every row).

TODO: even when a row is collapsed, consistent global rowIndex
*/
export function buildResourceLayouts(
  hierarchy: GenericNode[],
  hasNesting: boolean,
  expansions: ResourceEntityExpansions,
  expansionDefault: boolean,
  keepCollapsed = false,
): {
  layouts: GenericLayout<Resource | Group>[], // use for height computations. web of height relationships
  flatRowLayouts: RowLayout[], // displayed after expansion filtering, in visual order
  flatGroupColLayouts: GroupCellLayout[][], // displayed after expansion filtering
  totalCnt: number, // entire hierarchy, including collapsed descendants
} {
  const flatGroupColLayouts: GroupCellLayout[][] = []
  const flatRowLayouts: RowLayout[] = []

  function processNodes(
    nodes: GenericNode[],
    startingIndex: number,
    startingVisibleIndex: number,
    depth: number,
    rowDepth: number,
    indent: number,
    isVisible: boolean,
  ): [
    processNodes: GenericLayout<Resource | Group>[],
    totalCnt: number, // deep. visible or not
    visibleCnt: number,
  ] {
    const layouts: GenericLayout<Resource | Group>[] = []
    let totalCnt = 0 // visible or not
    let visibleCnt = 0

    // TODO: more DRY within
    for (const node of nodes) {

      // ResourceRow
      if ((node as ResourceNode).resourceFields) {
        const isExpanded = expansions[(node as ResourceNode).entity.id] ?? expansionDefault
        const rowIndex = startingIndex + totalCnt++
        const visibleIndex = startingVisibleIndex + visibleCnt++
        const resourceLayout: ResourceRowLayout = {
          rowIndex,
          visibleIndex,
          entity: (node as ResourceNode).entity,
          resourceFields: (node as ResourceNode).resourceFields,
          isExpanded,
          hasChildren: Boolean(node.children.length),
          depth,
          rowDepth,
          indent,
          children: [],
        }
        if (isVisible) {
          flatRowLayouts.push(resourceLayout)
          layouts.push(resourceLayout)
        }
        const areChildrenVisible = isVisible && (isExpanded || keepCollapsed)
        const [localChildren, subtreeTotalCnt, subtreeVisibleCnt] = processNodes(
          node.children,
          startingIndex + totalCnt,
          startingVisibleIndex + visibleCnt,
          depth + 1,
          rowDepth + 1,
          indent + 1,
          areChildrenVisible,
        )
        if (areChildrenVisible) {
          resourceLayout.children = localChildren as ResourceRowLayout[]
          visibleCnt += subtreeVisibleCnt
        }
        totalCnt += subtreeTotalCnt

      // GroupCell
      } else if ((node as GroupNode).pooledHeight) {
        const rowIndex = startingIndex + totalCnt // DON'T advance
        const visibleIndex = startingVisibleIndex + visibleCnt // DON'T advance
        const groupCellLayout: GroupCellLayout = {
          rowIndex,
          visibleIndex,
          rowSpan: 0, // populated very soon...
          entity: (node as GroupNode).entity,
          pooledHeight: true,
          children: [], // populates very soon...
        }
        if (isVisible) {
          ;(flatGroupColLayouts[depth] || (flatGroupColLayouts[depth] = []))
            .push(groupCellLayout)
          layouts.push(groupCellLayout)
        }
        const [localChildren, subtreeTotalCnt, subtreeVisibleCnt] = processNodes(
          node.children,
          startingIndex + totalCnt,
          startingVisibleIndex + visibleCnt,
          depth + 1,
          rowDepth, // do NOT advance
          indent,
          isVisible,
        )
        if (isVisible) {
          groupCellLayout.children = localChildren as (ResourceRowLayout | GroupCellLayout)[]
          groupCellLayout.rowSpan = subtreeTotalCnt
          visibleCnt += subtreeVisibleCnt
        }
        totalCnt += subtreeTotalCnt

      // GroupRow
      } else {
        const isExpanded = expansions[createGroupId((node as GroupRowLayout).entity)] ?? expansionDefault
        const rowIndex = startingIndex + totalCnt++
        const visibleIndex = startingVisibleIndex + visibleCnt++
        const groupRowLayout: GroupRowLayout = {
          rowIndex,
          visibleIndex,
          entity: (node as GroupNode).entity,
          pooledHeight: false,
          isExpanded,
          hasChildren: Boolean(node.children.length),
          depth,
          rowDepth,
          indent,
          children: [], // populates very soon...
        }
        if (isVisible) {
          flatRowLayouts.push(groupRowLayout)
          layouts.push(groupRowLayout)
        }
        const areChildrenVisible = isVisible && (isExpanded || keepCollapsed)
        const [localChildren, subtreeTotalCnt, subtreeVisibleCnt] = processNodes(
          node.children,
          startingIndex + totalCnt,
          startingVisibleIndex + visibleCnt,
          depth + 1,
          rowDepth + 1,
          indent + 1,
          areChildrenVisible,
        )
        if (areChildrenVisible) {
          groupRowLayout.children = localChildren as (ResourceRowLayout | GroupRowLayout | GroupCellLayout)[]
          visibleCnt += subtreeVisibleCnt
        }
        totalCnt += subtreeTotalCnt
      }
    }

    return [layouts, totalCnt, visibleCnt]
  }

  const [layouts, totalCnt] = processNodes(hierarchy, 0, 0, 0, 0, hasNesting ? 1 : 0, true)

  return {
    layouts,
    flatRowLayouts,
    flatGroupColLayouts,
    totalCnt,
  }
}

/*
The group columns' cells, per row, for a table of the first `rowCnt` rows: each cell in its first row,
its row span cut at the last row, so it never extends past a rendered row
*/
export function buildTableGroupColCells(
  flatGroupColLayouts: GroupCellLayout[][],
  groupColCnt: number,
  rowCnt: number,
): (TableGroupColCell | null)[][] {
  const rows: (TableGroupColCell | null)[][] = []

  for (let rowIndex = 0; rowIndex < rowCnt; rowIndex += 1) {
    rows.push(Array.from({ length: groupColCnt }, () => null))
  }

  for (let colIndex = 0; colIndex < groupColCnt; colIndex += 1) {
    for (const cellLayout of flatGroupColLayouts[colIndex] || []) {
      if (cellLayout.rowSpan && cellLayout.visibleIndex < rowCnt) {
        rows[cellLayout.visibleIndex][colIndex] = {
          group: cellLayout.entity,
          rowSpan: Math.min(cellLayout.rowSpan, rowCnt - cellLayout.visibleIndex),
        }
      }
    }
  }

  return rows
}
