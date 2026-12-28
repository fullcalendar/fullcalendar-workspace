/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { indices, type Axis, type Range, type runs } from './core'
import {
  cellId,
  edge,
  partition,
  surface,
  type Cursor,
  type Layout,
  type PaneSpec,
  type ColumnSpec,
  type RowBorderSide,
  type Surface,
  type Track,
} from './model'

type Role = 'columnheader' | 'rowheader' | 'cell' | 'gridcell'
type Column = ColumnSpec<any> & { rowHeader?: boolean }
type View = { rowLane?: unknown; columnLane?: unknown; paneLane?: unknown; crop?: boolean }
type Across = { width: string; insetInlineStart: string }
type Down = { top: string; height: string; minHeight?: string }
export type Node<C> = {
  key: string
  kind: 'header' | 'row' | 'column' | 'pane' | 'axis' | 'cell'
  // Cells take their vertical position from the subrow around them.
  box: Across & Partial<Down>
  i: number
  j: number
  column: C
  span: number
  attrs: {
    role?: Role
    id?: string
    'aria-hidden'?: boolean
    'aria-colindex'?: number
    'aria-rowspan'?: number
    // The only sides this element may draw. The stylesheet clears the others.
    'data-fg-edge'?: string
    'data-fg-section'?: string
    'data-fg-row'?: number
    'data-fg-col'?: number
    'data-fg-key'?: string
    tabIndex?: number
  }
}
export type Subrow<C> = {
  key: string
  i: number
  span: number
  box: Across & Partial<Down>
  edge?: string
  cells: Node<C>[]
}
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
  flow = false,
  surfaces,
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
  // The content brings its own borders and semantics.
  bare?: boolean
  // The browser decides the height of the only row.
  flow?: boolean
  // Lanes only draw again when their coordinates change.
  surfaces?: Map<string, Surface>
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
      line: string,
      type?: Role,
      span = 1,
      focused = focusRow === i,
    ): Node<C> {
      const col = offset + j
      const column = pane.columns[j]
      const ident = cellId(uid, id, key(i), col)
      if (type && !bare) {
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
        // A lane spans the other axis, so it survives a change there.
        key: kind + JSON.stringify([/^(row|pane)$/.test(kind) || column.id, /^(column|pane)$/.test(kind) || keys[i]]),
        attrs: bare
          ? {}
          : type
          ? {
              id: ident,
              'data-fg-edge': line,
              role: type,
              'aria-colindex': col + 1,
              'aria-rowspan': span > 1 ? span : undefined,
              ...(cells && !head
                ? {
                    'data-fg-section': id,
                    'data-fg-row': i,
                    'data-fg-key': key(i),
                    'data-fg-col': col,
                    tabIndex: focused && active?.col === col ? 0 : -1,
                  }
                : {}),
            }
          : { 'aria-hidden': true, 'data-fg-edge': line },
      }
    }
    const nodes: Node<C>[] = []
    const lists: List<C>[] = []
    // A header above lanes has one name. Everything it draws is decoration.
    const named = head && !!pane.laneHeader && !bare
    if (named && y.count)
      nodes.push(node('axis', y.count - 1, 0, { ...colBox(0), ...rowBox(y.count - 1) }, '', 'columnheader'))
    const laneRole = named ? undefined : head ? 'columnheader' : role
    if (!bare && !head) {
      if ((view?.rowLane || view?.paneLane) && x.count > 1 && !pane.laneHeader)
        throw Error('A lane spanning columns needs laneHeader')
      if ((view?.columnLane || view?.paneLane) && !rowLabel) throw Error('A lane spanning rows needs rowLabel')
      if (view?.rowLane && rowLabel) throw Error('Use a lane spanning rows with rowLabel')
    }
    if (view?.rowLane) {
      for (const i of !head && extra === 0 ? indices(visible, focusRow) : rows)
        nodes.push(node('row', i, 0, { ...rowBox(i), ...horizontal }, below(i), laneRole))
    } else if (view?.paneLane) {
      // The content of a bare grid can continue into the space under the rows.
      const tall = bare && visible.start === 0 && visible.end === y.count ? { minHeight: '100%' } : {}
      if (y.count) nodes.push(node('pane', 0, 0, { ...horizontal, ...vertical, ...tall }, '', laneRole))
    } else if (head && !view?.columnLane) {
      for (const i of rows)
        for (const j of cols)
          nodes.push(
            node('header', i, j, { ...colBox(j), ...rowBox(i) }, [between(j), below(i)].filter(Boolean).join(' '), laneRole),
          )
    } else if (view?.columnLane) {
      if (y.count) for (const j of cols) nodes.push(node('column', 0, j, { ...colBox(j), ...vertical }, between(j), laneRole))
    } else {
      if (pane.laneHeader && x.count > 1 && !bare) throw Error('Use a row lane under ' + pane.laneHeader)
      if (rowLabel && y.count && !bare)
        for (const j of cols) nodes.push(node('axis', 0, j, { ...colBox(j), ...vertical }, '', 'rowheader'))
      const from = Math.floor(clipX.origin / page) * page
      const to = Math.ceil((clipX.origin + clipX.size) / page) * page
      for (const list of partition(pane.columns, spans)) {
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
            return {
              key: keys[i],
              i,
              span,
              edge: bare ? undefined : below(i, span),
              box: { insetInlineStart: start + 'px', width: end - start + 'px', ...rowBox(i, span) },
              cells: own
                .filter((j) => (j === extra && i === home) || (shown && inside.includes(j)))
                .map((j) =>
                  node(
                    'cell',
                    i,
                    j,
                    colBox(j, start),
                    between(j),
                    rowLabel ? undefined : pane.columns[j].rowHeader ? 'rowheader' : role,
                    span,
                    home === i,
                  ),
                ),
            }
          }),
        })
      }
    }
    return { t, nodes, lists, area, background }
  })
  const proxies = [...owners]
    .sort(([a], [b]) => a - b)
    .map(([i, entries]) => ({
      i,
      key: key(i),
      owns: [...entries]
        .sort(([a], [b]) => a - b)
        .map(([, id]) => id)
        .join(' '),
    }))
  return { ports, proxies }
}
