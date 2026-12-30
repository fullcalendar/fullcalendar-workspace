export interface TreeRow {
  key: string
  depth: number
  index: number // logical order, including collapsed descendants
  isExpanded: boolean
  hasChildren: boolean
}

export interface TreeSpan<Group> {
  group: Group
  key: string
  start: number // first visible owner
  end: number // exclusive visible end
  index: number
  rowSpan: number // logical span
}

interface TreeInput<Node, Data, Group> {
  children: (node: Node) => Node[]
  key: (node: Node) => string
  group: (node: Node) => Group
  data: (node: Node) => Data
  expanded: (key: string) => boolean
  groupColumns: number
  includeCollapsed?: boolean
  limit?: number
}

// One walk assigns logical indices and visible extents. Column groups
// contribute no depth and never own a row or a disclosure control.
export function projectTree<Node, Data, Group>(roots: Node[], input: TreeInput<Node, Data, Group>) {
  const rows: (TreeRow & Data)[] = []
  const groupCols: TreeSpan<Group>[][] = []
  const indexByKey = new Map<string, number>()
  let totalCnt = 0
  let hasNesting = false

  function walk(nodes: Node[], level: number, shown: boolean) {
    for (const node of nodes) {
      const key = input.key(node)
      const children = input.children(node)
      const index = totalCnt
      const start = rows.length
      if (level < input.groupColumns) {
        walk(children, level + 1, shown)
        if (rows.length > start) {
          const column = groupCols[level] ||= []
          column.push({ key, group: input.group(node), start, end: rows.length, index, rowSpan: totalCnt - index })
          indexByKey.set(key, start)
        }
      } else {
        const isExpanded = input.expanded(key)
        const hasChildren = Boolean(children.length)
        if (shown && (input.limit == null || start < input.limit)) {
          indexByKey.set(key, start)
          rows.push({ ...input.data(node), key, depth: level - input.groupColumns, index, isExpanded, hasChildren })
        }
        totalCnt += 1
        hasNesting ||= hasChildren
        walk(children, level + 1, shown && (isExpanded || input.includeCollapsed))
      }
    }
  }

  walk(roots, 0, true)
  return { rows, groupCols, indexByKey, totalCnt, hasNesting }
}

// Emit one native cell at the visible owner of each retained span.
export function buildTableGroupColCells<Group>(columns: TreeSpan<Group>[][], rowCount: number) {
  const cells: ({ group: Group, rowSpan: number } | null)[][] =
    Array.from({ length: rowCount }, () => columns.map(() => null))
  columns.forEach((column, col) => {
    for (const { group, start, end } of column) {
      if (start < rowCount) {
        cells[start][col] = { group, rowSpan: Math.min(end, rowCount) - start }
      }
    }
  })
  return cells
}

export function expanderProps(expanded: boolean, managed: boolean, onExpandedChange: (expanded: boolean) => void) {
  return {
    type: 'button' as const,
    'aria-expanded': expanded,
    'data-fg-expander': '',
    tabIndex: managed ? -1 : undefined,
    onClick() {
      onExpandedChange(!expanded)
    },
  }
}
