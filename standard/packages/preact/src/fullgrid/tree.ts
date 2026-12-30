/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
// Choices by row key. Rows that aren't in here use the default.
export type Expansion = { readonly [key: string]: boolean }
export interface TreeSpec<R> {
  children: (row: R) => readonly R[] | null | undefined
  defaultExpanded?: boolean | ((row: R, depth: number) => boolean)
  // With this the caller keeps the choices, and applies every requested change.
  expanded?: Expansion
  onExpandedChange?: (expanded: Expansion, change: { key: string | number; row: R; expanded: boolean }) => void
}
// Where a row is among all rows, including the ones inside collapsed branches.
export interface TreeNode {
  depth: number
  // Missing on a leaf.
  expanded?: boolean
  parent?: string
  index: number
  // This row and everything under it.
  size: number
  position: number
  siblings: number
}
export interface TreeRows<R> {
  rows: R[]
  keys: { list: string[]; raw: (string | number)[]; byKey: Map<string, number> }
  nodes: TreeNode[]
  // By key, for every row that has a parent.
  parents: Map<string, string>
  total: number
}

// Known descendants of a collapsed row still count, so they keep their place in
// the announced order. Only rows with expanded ancestors get a place on screen.
export function flatten<R>(
  roots: readonly R[],
  rowKey: keyof R | ((row: R) => string | number),
  { children, defaultExpanded = true }: TreeSpec<R>,
  choices: Expansion,
  id: string,
  last?: TreeRows<R>,
): TreeRows<R> {
  const out: TreeRows<R> = { rows: [], keys: { list: [], raw: [], byKey: new Map() }, nodes: [], parents: new Map(), total: 0 }
  const seen = new Set<string>()
  function walk(siblings: readonly R[], depth: number, parent: string | undefined, shown: boolean) {
    siblings.forEach((row, n) => {
      const raw = (typeof rowKey === 'function' ? rowKey(row) : row[rowKey]) as string | number
      const key = String(raw)
      if (seen.has(key)) throw Error('Duplicate row key in ' + id)
      seen.add(key)
      if (parent !== undefined) out.parents.set(key, parent)
      const inside = children(row) ?? []
      const expanded = inside.length
        ? (choices[key] ?? (typeof defaultExpanded === 'function' ? defaultExpanded(row, depth) : defaultExpanded))
        : undefined
      const node: TreeNode = { depth, expanded, parent, index: out.total++, size: 1, position: n + 1, siblings: siblings.length }
      const at = out.rows.length
      if (shown) {
        out.keys.byKey.set(key, at)
        out.keys.list.push(key)
        out.keys.raw.push(raw)
        out.rows.push(row)
        out.nodes.push(node)
      }
      walk(inside, depth + 1, key, shown && !!expanded)
      node.size = out.total - node.index
      // Content that depends on an unchanged node doesn't draw again.
      const old = shown && last?.nodes[last.keys.byKey.get(key) ?? -1]
      if (old && (Object.keys(node) as (keyof TreeNode)[]).every((k) => old[k] === node[k])) out.nodes[at] = old
    })
  }
  walk(roots, 0, undefined, true)
  return out
}

// How many announced rows a run of visible ones covers.
export function spanOf(nodes: readonly TreeNode[] | undefined, i: number, span: number) {
  if (!nodes) return span
  let end = nodes[i].index + 1
  for (let n = i; n < i + span; n++) end = Math.max(end, nodes[n].index + (nodes[n].expanded ? 1 : nodes[n].size))
  return end - nodes[i].index
}

// The row itself, or its closest ancestor with a place on screen.
export function visibleKey(key: string, byKey: Map<string, number>, parents: Map<string, string> | undefined) {
  let at: string | undefined = key
  while (at !== undefined && !byKey.has(at)) at = parents?.get(at)
  return at
}

// What a cell needs to draw a disclosure button. The caller gives it a name.
export interface TreeCell {
  depth: number
  hasChildren: boolean
  // Missing on a leaf, along with the props of its button.
  expanded?: boolean
  expanderProps?: { type: 'button'; 'aria-expanded': boolean; 'data-fg-expander': ''; [name: string]: unknown }
}
export function treeCells(names: { click: string; tab: string }, toggle: (key: string) => void) {
  const made = [new WeakMap<TreeNode, TreeCell>(), new WeakMap<TreeNode, TreeCell>()]
  return (node: TreeNode | undefined, key: string, cells: boolean) => {
    if (!node) return
    const known = made[Number(cells)]
    let cell = known.get(node)
    if (!cell) {
      const { depth, expanded } = node
      cell = { depth, hasChildren: expanded !== undefined, expanded }
      if (expanded !== undefined)
        cell.expanderProps = {
          type: 'button',
          'aria-expanded': expanded,
          'data-fg-expander': '',
          // The cell around it already is a stop.
          ...(cells && { [names.tab]: -1 }),
          [names.click]: () => toggle(key),
        }
      known.set(node, cell)
    }
    return cell
  }
}
// The choices after a request to open or close one row.
export function toggled<R>({ rows, keys, nodes }: TreeRows<R>, choices: Expansion, key: string) {
  const i = keys.byKey.get(key)
  if (i === undefined || nodes[i].expanded === undefined) return
  const expanded = !nodes[i].expanded
  return { next: { ...choices, [key]: expanded }, change: { key: keys.raw[i], row: rows[i], expanded } }
}
