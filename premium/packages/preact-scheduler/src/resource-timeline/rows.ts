import { projectTree, type TreeRow, type TreeSpan } from '@fullcalendar/preact/fullgrid/tree'
import { createEntityId, Group, GroupNode, ResourceNode } from '../resource/resource-hierarchy'
import { Resource } from '../resource/resource'
import { ResourceEntityExpansions } from '../resource/store/reducers/resource-entity-expansions'

/*
ResourceTimeline's rows. Rows are a flat list in visual order, and the only things with a height. A
group column's cell (a resourceColumn with `group`) is beside a run of rows: its top and height are
theirs. See planning/resource-rows-plan.md
*/

export const ROW_BORDER_WIDTH = 1

export interface ResourceRow extends TreeRow {
  entity: Resource
  resourceFields: any // see ResourceNode
}

// a resource group's header row
export interface GroupRow extends TreeRow {
  entity: Group
  resourceFields?: undefined
}

export type Row = ResourceRow | GroupRow

export function isResourceRow(row: Row): row is ResourceRow {
  return Boolean(row.resourceFields)
}

// a group column's cell, beside the rows of its group
export type GroupCell = TreeSpan<Group>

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
  limit?: number,
): RowModel {
  const model = projectTree(hierarchy, {
    key: node => createEntityId(node.entity),
    children: node => node.children,
    group: node => node.entity as Group,
    data: node => ({
      entity: node.entity,
      resourceFields: (node as ResourceNode).resourceFields,
    }) as Pick<ResourceRow, 'entity' | 'resourceFields'> | Pick<GroupRow, 'entity'>,
    expanded: key => expansions[key] ?? expansionDefault,
    groupColumns: groupColCnt,
    includeCollapsed: keepCollapsed,
    limit,
  })
  if (limit != null) {
    while (model.rows.length && !isResourceRow(model.rows[model.rows.length - 1])) {
      model.indexByKey.delete(model.rows.pop().key)
    }
  }
  return model
}
