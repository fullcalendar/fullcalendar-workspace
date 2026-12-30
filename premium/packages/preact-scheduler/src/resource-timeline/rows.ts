import { createEntityId, Group, GroupNode, ResourceNode } from '../resource/resource-hierarchy'
import { Resource } from '../resource/resource'
import { ResourceEntityExpansions } from '../resource/store/reducers/resource-entity-expansions'

/*
ResourceTimeline's rows, as a tree for FullGrid, which flattens it to the rows that show. A group is
either a row with its resources under it, or a cell in a group column (a resourceColumn with `group`),
beside its rows
*/

interface RowBase {
  key: string // createEntityId(entity)
  children: Row[]
  groups: GroupCell[] // of each group column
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

// what the rows beside a group column's cell share
export interface GroupCell {
  key: string // createEntityId(group)
  group: Group
}

export interface RowModel {
  rows: Row[] // the top-level ones
  byKey: Map<string, Row>
  hasNesting: boolean // some row has rows under it, shown or not
  isTruncated: boolean
}

/*
The hierarchy's first `groupColCnt` levels are groups shown as columns. Every node under them is a row: a
resource's, or a deeper group's header
*/
export function buildRowModel(
  hierarchy: (GroupNode | ResourceNode)[],
  groupColCnt: number,
  maxRows = Infinity, // in visual order. those of a collapsed row count too
): RowModel {
  const byKey = new Map<string, Row>()
  let hasNesting = false
  let isTruncated = false

  function build(nodes: (GroupNode | ResourceNode)[], groups: GroupCell[]): Row[] {
    const rows: Row[] = []

    for (const node of nodes) {
      const key = createEntityId(node.entity)

      if (byKey.size >= maxRows) {
        isTruncated = true
      } else if (groups.length < groupColCnt) {
        rows.push(...build(node.children, [...groups, { key, group: node.entity as Group }]))
      } else {
        const row = {
          key,
          entity: node.entity,
          resourceFields: (node as ResourceNode).resourceFields,
          children: [],
          groups,
        } as Row

        hasNesting ||= node.children.length > 0
        byKey.set(key, row)
        rows.push(row)
        row.children = build(node.children, groups)
      }
    }

    return rows
  }

  return { rows: build(hierarchy, []), byKey, hasNesting, isTruncated }
}

export function getRowChildren(row: Row): Row[] {
  return row.children
}

// the last row that shows, whose bottom border the table's edge replaces
export function findLastRow(
  rows: Row[],
  expansions: ResourceEntityExpansions,
  expansionDefault: boolean,
): Row | undefined {
  const row = rows[rows.length - 1]

  return row && (
    ((expansions[row.key] ?? expansionDefault) && findLastRow(row.children, expansions, expansionDefault)) || row
  )
}
