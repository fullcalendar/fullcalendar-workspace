/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { indices, type Axis, type Range, type runs } from './core'
import {
  cellId,
  edge,
  headCells,
  headSpans,
  partition,
  surface,
  type Cursor,
  type Layout,
  type PaneSpec,
  type ColumnSpec,
  type RowBorderSide,
  type Surface,
  type HeadMerge,
  type HeadPlace,
  type TierSpec,
  type Track,
} from './model'
import { spanOf, type TreeNode } from './tree'

type Role = 'columnheader' | 'rowheader' | 'cell' | 'gridcell'
type Column = ColumnSpec<any> & { rowHeader?: boolean }
type View = {
  rowLane?: unknown
  columnLane?: unknown
  paneLane?: unknown
  crop?: boolean
  wide?: { when: (row: any, index: number) => boolean }
  tiers?: readonly TierSpec[]
  mergeBy?: HeadMerge
  plain?: (place: HeadPlace) => boolean
}
type Across = { width: string; insetInlineStart: string }
// Cells of a tier follow each other in normal flow.
type Beside = { width: string; insetInlineStart?: string; marginInlineStart?: string }
type Down = { top: string; height: string; minHeight?: string; flex?: string; gridTemplateRows?: string }
// Whatever the caller adds to a row. The grid's own attributes win.
type Extra = object
export type Node<C> = {
  key: string
  kind: 'header' | 'row' | 'column' | 'pane' | 'axis' | 'cell'
  // Cells take their vertical position from the subrow around them.
  box: Beside & Partial<Down>
  i: number
  j: number
  column: C
  span: number
  // How many columns a header covers.
  across: number
  // One cell for all of the row's ordinary columns.
  wide?: boolean
  attrs: {
    role?: Role
    id?: string
    'aria-hidden'?: boolean
    'aria-colindex'?: number
    'aria-colspan'?: number
    'aria-rowspan'?: number
    'aria-expanded'?: boolean
    'aria-label'?: string
    // The only sides this element may draw. The stylesheet clears the others.
    'data-fg-edge'?: string
    'data-fg-section'?: string
    'data-fg-row'?: number
    'data-fg-col'?: number
    // Rows on screen, where the announced span also counts the collapsed ones.
    'data-fg-span'?: number
    tabIndex?: number
  }
}
export type Subrow<C> = {
  key: string
  i: number
  span: number
  box: Across & Partial<Down>
  edge?: string
  // Only where this element is the whole row.
  attrs?: RowAttrs
  cells: Node<C>[]
}
// What a screen reader learns about a row. Its cells can sit in several panes.
export type RowAttrs = {
  role: 'row'
  'aria-rowindex': number
  'aria-level'?: number
  'aria-posinset'?: number
  'aria-setsize'?: number
  'aria-expanded'?: boolean
}
export type TierRow<C> = { key: string; tier: TierSpec; cells: Node<C>[] }
export type List<C> = { key: string; merged?: C; rows: Subrow<C>[] }

// Bound the painted width of a subrow without moving its cells on every
// window shift. Its origin only changes when the window reaches another page,
// and every cell in view moves then, so pages are many windows wide.
const page = 16384

const sameRange = (a: Range, b: Range) => a.start === b.start && a.end === b.end
function same(a: any, b: any): boolean {
  const names = Object.keys(b)
  return (
    names.length === Object.keys(a).length &&
    names.every((k) => a[k] === b[k] || ((k === 'box' || k === 'attrs') && same(a[k], b[k])))
  )
}
// Keep the objects of rows and cells that didn't change. Svelte draws whatever
// depends on a new object again.
export function reuse<C>(old: List<C>[], lists: List<C>[]) {
  const before = new Map(old.flatMap((l) => l.rows.map((r) => [l.key + '\0' + r.key, r])))
  for (const { key, rows } of lists)
    rows.forEach((row, n) => {
      const was = before.get(key + '\0' + row.key)
      if (!was) return
      const cells = new Map(was.cells.map((c) => [c.key, c]))
      row.cells = row.cells.map((c) => {
        const kept = cells.get(c.key)
        return kept && same(kept, c) ? kept : c
      })
      if (row.cells.length === was.cells.length && row.cells.every((c, i) => c === was.cells[i])) row.cells = was.cells
      if (same(was, row)) rows[n] = was
    })
}
function sameSurface(a: Surface, b: Surface) {
  return (
    a.print === b.print &&
    a.x === b.x &&
    a.y === b.y &&
    sameRange(a.columns, b.columns) &&
    sameRange(a.rows, b.rows) &&
    sameRange(a.clipX.range, b.clipX.range) &&
    sameRange(a.clipY.range, b.clipY.range) &&
    a.columnBorderSide === b.columnBorderSide &&
    a.rowBorderSide === b.rowBorderSide &&
    a.isNarrow === b.isNarrow &&
    a.layout === b.layout
  )
}

// Lanes only draw again when their coordinates change.
export function keepSurface(surfaces: Map<string, Surface> | undefined, pane: string, area: Surface) {
  const old = surfaces?.get(pane)
  if (old && sameSurface(old, area)) return old
  surfaces?.set(pane, area)
  return area
}

// Compute visual rectangles and semantic owners together, before rendering
// either host. The retained focus cell must not enlarge the paint window.
export function project<C extends Column>({
  tracks,
  y,
  visible,
  spans,
  keys,
  views,
  id,
  uid,
  head,
  rowLabel,
  cells,
  active,
  focusRow,
  side,
  isNarrow,
  layout,
  bare = false,
  semantic = !bare,
  treeCol,
  flow = false,
  stretch,
  extra: extraOf,
  surfaces,
  data,
  nodes: tree,
  levels = false,
  grouped,
  start,
  total,
  tiered = 0,
}: {
  tracks: Track<PaneSpec<C>>[]
  y: Axis
  visible: Range
  spans: Map<C, ReturnType<typeof runs>>
  keys: string[]
  views: Record<string, View> | undefined
  id: string
  uid: string
  head: boolean
  rowLabel: string | undefined
  cells: boolean
  active: Cursor | undefined
  focusRow: number
  side: RowBorderSide
  isNarrow: boolean
  layout?: Layout
  // The content brings its own borders.
  bare?: boolean
  // The column with the names of the rows, where a tree has its buttons.
  treeCol: number
  // The grid gives the rows and cells their roles.
  semantic?: boolean
  // The browser decides the height of the only row.
  flow?: boolean
  // How each row in normal flow fills the viewport.
  stretch?: (i: number) => { flex: string; gridTemplateRows: string }
  extra?: (i: number) => Extra | undefined
  // Lanes only draw again when their coordinates change.
  surfaces?: Map<string, Surface>
  data: readonly any[]
  nodes?: readonly TreeNode[]
  // The rows are announced as a tree.
  levels?: boolean
  // Something around this section already groups rows.
  grouped: boolean
  // The announced rows before this section, and in it.
  start: number
  total: number
  // How many rows the panes of a header stack inside its only one.
  tiered?: number
}) {
  const owners = new Map<number, Map<number, string>>()
  const role = cells ? 'gridcell' : 'cell'
  const key = (i: number) => (rowLabel ? id : keys[i])
  const rows = indices(visible)
  // Forget the panes that are gone.
  for (const id of surfaces?.keys() ?? []) if (!tracks.some((t) => t.pane.id === id)) surfaces!.delete(id)
  const ports = tracks.map((t) => {
    const { x, offset, pane, range } = t
    const view = views?.[pane.id]
    const shared = { columnBorderSide: t.side, rowBorderSide: side, isNarrow, layout }
    const area = keepSurface(surfaces, pane.id, surface(x, y, range, visible, false, shared, view?.crop))
    const { clipX, clipY } = area
    const horizontal = { insetInlineStart: clipX.origin + 'px', width: clipX.size + 'px' }
    const vertical = flow ? {} : { top: clipY.origin + 'px', height: clipY.size + 'px' }
    const background = { ...horizontal, ...vertical }
    const extra =
      focusRow >= 0 && active && active.col >= offset && active.col < offset + (pane.laneHeader ? 1 : x.count)
        ? active.col - offset
        : -1
    const cols = indices(range, extra)
    const colBox = (j: number, origin = 0) => ({
      insetInlineStart: x.edge(j) - origin + 'px',
      width: x.edge(j + 1) - x.edge(j) + 'px',
    })
    const rowBox = (i: number, span = 1): Partial<Down> =>
      flow ? {} : { top: y.edge(i) + 'px', height: y.edge(i + span) - y.edge(i) + 'px' }
    const between = (j: number) => edge(t.side, j, j + 1, x.count)
    const below = (i: number, span = 1) => edge(side, i, i + span, y.count)
    function node(
      kind: Node<C>['kind'],
      i: number,
      j: number,
      box: Node<C>['box'],
      edges: string,
      type?: Role,
      span = 1,
      focused = focusRow === i,
      // The columns of a wide cell.
      across = 0,
    ): Node<C> {
      const col = offset + j
      const column = pane.columns[j]
      const spoken = rowLabel ? 1 : spanOf(tree, i, span)
      const line = bare ? undefined : edges
      const ident = cellId(uid, id, key(i), col)
      if (type && semantic) {
        if (!owners.has(i)) owners.set(i, new Map())
        owners.get(i)!.set(col, ident)
      }
      return {
        kind,
        i,
        j,
        box,
        column,
        span,
        across: across || 1,
        // A lane spans the other axis, so it survives a change there.
        key: kind + JSON.stringify([/^(row|pane)$/.test(kind) || column.id, /^(column|pane)$/.test(kind) || keys[i]]),
        wide: (kind === 'cell' && across > 0) || undefined,
        attrs: !semantic
          ? bare ? {} : { 'data-fg-edge': line }
          : type
          ? {
              id: ident,
              'data-fg-edge': line,
              role: type,
              'aria-colindex': col + 1,
              'aria-colspan': across > 1 ? across : undefined,
              'aria-rowspan': spoken > 1 ? spoken : undefined,
              'data-fg-span': spoken !== span ? span : undefined,
              'aria-expanded': levels && !rowLabel && col <= treeCol && treeCol < col + (across || 1) ? tree?.[i].expanded : undefined,
              // A header can't take its name from the lines and labels in a lane. In a
              // bare grid the content brings hidden text, which more screen readers announce.
              ...(rowLabel && !bare && type === 'rowheader' && kind !== 'axis' && { 'aria-label': rowLabel }),
              ...(cells && !head && (column.focusable !== false || across > 1 || pane.laneHeader)
                ? {
                    'data-fg-section': id,
                    'data-fg-row': i,
                    'data-fg-col': col,
                    tabIndex: focused && active && active.col >= col && active.col < col + (across || 1) ? 0 : -1,
                  }
                : {}),
            }
          : { 'aria-hidden': true, 'data-fg-edge': line },
      }
    }
    // The content of a bare grid can continue into the space under the rows.
    const tall = bare && visible.start === 0 && visible.end === y.count ? { minHeight: '100%' } : {}
    const nodes: Node<C>[] = []
    const lists: List<C>[] = []
    const tiers: TierRow<C>[] = []
    // A header above lanes has one name. Everything it draws is decoration.
    const named = head && !!pane.laneHeader && semantic
    if (named && y.count) {
      const i = tiered ? 0 : y.count - 1
      nodes.push(node('axis', i, 0, { ...colBox(0), ...rowBox(i) }, '', 'columnheader', tiered || 1))
    }
    const roleOf = (column: C) => (column.rowHeader ? 'rowheader' : role)
    const laneRole = named ? undefined : head ? 'columnheader' : x.count > 1 ? role : roleOf(pane.columns[0])
    if (semantic && !head) {
      if ((view?.rowLane || view?.paneLane) && x.count > 1 && !pane.laneHeader)
        throw Error('A lane spanning columns needs laneHeader')
      if ((view?.columnLane || view?.paneLane) && !rowLabel) throw Error('A lane spanning rows needs rowLabel')
      if (view?.rowLane && rowLabel) throw Error('Use a lane spanning rows with rowLabel')
    }
    // The header cells that show, each with all the columns it covers.
    function headers(i: number, from: { mergeBy?: HeadMerge; plain?: (place: HeadPlace) => boolean }, make: (j: number, across: number, type: Role | undefined) => Node<C>) {
      const row = data[tiered ? 0 : i]
      const run = headSpans(pane.columns, from.mergeBy, row)
      // Only the tier with the focus keeps a cell that scrolled away.
      const shown = tiered && active?.key !== keys[i] ? indices(range) : cols
      const starts = run ? [...new Set(shown.map((j) => run.start[j]))] : shown
      return starts.map((j) => {
        const cell = make(j, run?.span[j] ?? 1, laneRole && from.plain?.({ row, column: pane.columns[j], index: j }) ? role : laneRole)
        return run?.keys[j] ? { ...cell, key: 'shared' + run.keys[j] + keys[i] } : cell
      })
    }
    if (view?.tiers) {
      view.tiers.forEach((tier, n) => {
        let end = 0
        const cells = headers(n, tier, (j, across, type) => {
          const box = { width: x.edge(j + across) - x.edge(j) + 'px', marginInlineStart: x.edge(j) - x.edge(end) + 'px' }
          end = j + across
          const { length } = view.tiers!
          const edges = [edge(t.side, j, j + across, x.count), edge(side, n, n + 1, length)].filter(Boolean).join(' ')
          return node('header', n, j, box, edges, type, n === length - 1 && !named ? tiered - n : 1, false, across)
        })
        tiers.push({ key: tier.id, tier, cells })
      })
    } else if (view?.rowLane) {
      for (const i of !head && extra === 0 ? indices(visible, focusRow) : rows)
        nodes.push(node('row', i, 0, { ...rowBox(i), ...horizontal }, below(i), laneRole))
    } else if (view?.paneLane) {
      if (y.count) nodes.push(node('pane', 0, 0, { ...horizontal, ...vertical, ...tall }, '', laneRole))
    } else if (head && !view?.columnLane) {
      for (const i of rows)
        nodes.push(
          ...headers(i, view ?? {}, (j, across, type) =>
            node('header', i, j, { insetInlineStart: x.edge(j) + 'px', width: x.edge(j + across) - x.edge(j) + 'px', ...rowBox(i) },
              [edge(t.side, j, j + across, x.count), below(i)].filter(Boolean).join(' '), type, tiered || 1, false, across),
          ),
        )
    } else if (view?.columnLane) {
      if (y.count) for (const j of cols) nodes.push(node('column', 0, j, { ...colBox(j), ...vertical, ...tall }, between(j), laneRole && !head ? roleOf(pane.columns[j]) : laneRole))
    } else {
      if (pane.laneHeader && x.count > 1 && semantic) throw Error('Use a row lane under ' + pane.laneHeader)
      if (rowLabel && y.count && semantic)
        for (const j of cols) nodes.push(node('axis', 0, j, { ...colBox(j), ...vertical }, '', 'rowheader'))
      const from = Math.floor(clipX.origin / page) * page
      const to = Math.ceil((clipX.origin + clipX.size) / page) * page
      const parts = partition(pane.columns, spans)
      const ordinary = parts.find((l) => !l.merged)
      if (view?.wide && parts.some((l) => !l.merged && l !== ordinary)) throw Error('A merged column can’t be between the ones a wide cell covers')
      for (const list of parts) {
        const own = cols.filter((j) => j >= list.start && j < list.end)
        if (!own.length) continue
        const run = list.merged && spans.get(list.merged)
        const inside = own.filter((j) => j >= range.start && j < range.end)
        const retained = !rowLabel && own.includes(extra) ? focusRow : -1
        const subset = inside.length ? indices(visible, retained) : [focusRow]
        const start = Math.max(x.edge(list.start), from)
        const end = Math.max(start, Math.min(x.edge(list.end), to))
        const starts = run ? [...new Set(subset.map((i) => run.start[i]))] : subset
        const home = run && focusRow >= 0 ? run.start[focusRow] : focusRow
        lists.push({
          key: list.key,
          merged: list.merged,
          rows: starts.map((i) => {
            const span = run?.span[i] ?? 1
            const shown = run || (i >= visible.start && i < visible.end)
            const wide = !run && view?.wide?.when(data[i], i)
            const across = list.end - list.start
            const cellRole = (j: number) => (rowLabel ? undefined : roleOf(pane.columns[j]))
            return {
              key: keys[i],
              i,
              span,
              edge: bare ? undefined : below(i, span),
              box: { insetInlineStart: start + 'px', width: end - start + 'px', ...rowBox(i, span), ...stretch?.(i) },
              cells: wide
                ? list === ordinary && (shown || i === home)
                  ? [
                      node(
                        'cell',
                        i,
                        list.start,
                        { insetInlineStart: x.edge(list.start) - start + 'px', width: x.edge(list.end) - x.edge(list.start) + 'px' },
                        edge(t.side, list.start, list.end, x.count),
                        rowLabel ? undefined : pane.columns.slice(list.start, list.end).some((c) => c.rowHeader) ? 'rowheader' : role,
                        1,
                        focusRow === i,
                        across,
                      ),
                    ]
                  : []
                : own
                .filter((j) => (j === extra && i === home) || (shown && inside.includes(j)))
                .map((j) =>
                  node(
                    'cell',
                    i,
                    j,
                    colBox(j, start),
                    between(j),
                    cellRole(j),
                    span,
                    home === i,
                  ),
                ),
            }
          }),
        })
      }
    }
    return { t, nodes, lists, tiers, area, background: { ...background, ...tall } }
  })
  const describe = (i: number) => ({ ...extraOf?.(i), ...rowAttrs(i, start, tree?.[i], levels) })
  // An element around all cells of a row is the row. Other rows refer to theirs.
  const [only] = ports
  const own = !semantic || !owners.size ? undefined : total === 1 ? 'section' : ports.length === 1 && !only.nodes.length && only.lists.length === 1 ? 'subrow' : undefined
  const proxies = own
    ? []
    : [...owners]
        .sort(([a], [b]) => a - b)
        .map(([i, entries]) => ({
          key: key(i),
          attrs: describe(i),
          owns: [...entries]
            .sort(([a], [b]) => a - b)
            .map(([, id]) => id)
            .join(' '),
        }))
  if (own === 'subrow') for (const row of only.lists[0].rows) row.attrs = describe(row.i)
  const attrs = !semantic ? undefined : own === 'section' ? describe([...owners.keys()][0]) : own === 'subrow' && !grouped ? group : undefined
  return { ports, proxies, attrs }
}
const group = { role: 'rowgroup' } as const

export function rowAttrs(i: number, start: number, node: TreeNode | undefined, levels = false): RowAttrs {
  return {
    role: 'row',
    'aria-rowindex': start + (node?.index ?? i) + 1,
    ...(node &&
      levels && {
        'aria-level': node.depth + 1,
        'aria-posinset': node.position,
        'aria-setsize': node.siblings,
        'aria-expanded': node.expanded,
      }),
  }
}

// The same for paper, where one strip of cells is a row. Rows beside a merged
// cell are inside its strip, so they refer to their cells.
export function paperRoles<C extends Column, P extends PaneSpec<C>>(input: {
  tracks: Track<P>[]
  uid: string
  id: string
  keys: string[]
  spans: Map<C, ReturnType<typeof runs>>
  isWide: (pane: string, i: number) => boolean
  isLane: (pane: string) => boolean
  head: boolean
  rowLabel: string | undefined
  start: number
  nodes: readonly TreeNode[] | undefined
  extra?: (i: number) => Extra | undefined
  views?: Record<string, View>
  tiered?: number
  data: readonly any[]
}) {
  const { views, tiered = 0, data, tracks, uid, id, keys, spans, isWide, isLane, head, rowLabel, start, nodes, extra } = input
  const row = (i: number) => ({ ...extra?.(i), ...rowAttrs(i, start, nodes?.[i]) })
  function cell({ pane, offset }: Track<P>, j: number, i: number, across = 1) {
    const covered = pane.columns.slice(j, j + across)
    const named = covered.some((c) => c.rowHeader)
    // Lanes have a single header. Everything else in there is decoration.
    if (head && pane.laneHeader && j) return { 'aria-hidden': true, id: undefined } as const
    const name = head && pane.laneHeader
    const col = offset + (pane.laneHeader ? 0 : j)
    const { tiers, plain } = views?.[pane.id] ?? {}
    // In a header with tiers the row is one of those.
    const rows = tiered && (!tiers || name) ? tiered : tiers && i === tiers.length - 1 ? tiered - i : 1
    const spoken = rowLabel ? 1 : head ? rows : spanOf(nodes, i, spans.get(covered[0])?.span[i] ?? 1)
    const empty = (tiers ? tiers[i].plain : plain)?.({ row: data[tiered ? 0 : i], column: covered[0], index: j })
    return {
      id: cellId(uid, id, rowLabel ? id : keys[i], col),
      role: head ? (name || !empty ? 'columnheader' : 'cell') : named ? 'rowheader' : 'cell',
      'aria-colindex': col + 1,
      'aria-colspan': across > 1 ? across : undefined,
      'aria-rowspan': spoken > 1 ? spoken : undefined,
      ...(name && { 'aria-label': name }),
    } as const
  }
  function owned(from: number, count: number) {
    return Array.from({ length: count }, (_, n) => {
      const i = from + n
      const ids = tracks.flatMap((t) => {
        if (isLane(t.pane.id)) return cell(t, 0, i).id ?? []
        const first = t.pane.columns.findIndex((c) => !spans.has(c))
        return t.pane.columns.flatMap((c, j) => {
          const run = spans.get(c)
          return (run ? run.start[i] === i : j === first || !isWide(t.pane.id, i)) ? (cell(t, j, i).id ?? []) : []
        })
      })
      return { ...row(i), 'aria-owns': ids.join(' ') }
    })
  }
  // The rows that the panes of a header stack inside its only one.
  function stacked() {
    return Array.from({ length: tiered }, (_, n) => {
      const ids = tracks.flatMap((t) => {
        const view = views?.[t.pane.id]
        if (t.pane.laneHeader || isLane(t.pane.id) !== !!view?.tiers) return n ? [] : (cell(t, 0, 0).id ?? [])
        const from = view?.tiers ? view.tiers[n] : n ? undefined : view
        return from || !n ? headCells(t.pane.columns, from?.mergeBy, data[0]).map(({ j }) => cell(t, j, view?.tiers ? n : 0).id ?? []).flat() : []
      })
      return { ...row(n), 'aria-owns': ids.join(' ') }
    })
  }
  return { row, cell, owned, stacked }
}
export type PaperRoles = ReturnType<typeof paperRoles<any, any>>
