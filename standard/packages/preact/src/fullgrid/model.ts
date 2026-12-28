/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { Axis, Slice, basis, distribute, isFit, runs, type Range, type Size } from './core'
import { Channel, Registry, scrollIntoView, type Height } from './browser'
import type { List } from './project'

export interface ColumnSpec<R> {
  id: string
  width?: Size
  // Labels keep their explicit lines. A narrower column clips them.
  whiteSpace?: 'nowrap' | 'pre'
  mergeBy?: (row: R) => string | number | undefined
}
export type ColumnBorderSide = 'start' | 'end'
export type RowBorderSide = 'top' | 'bottom'
export type SectionKind = 'head' | 'body' | 'foot'
export interface DividerSpec {
  // A pane's divider passes every section. A function can tell them apart.
  className?: string | ((section: { id: string; kind: SectionKind }) => string)
  size?: number | 'fit'
}
export interface PaneSpec<C extends ColumnSpec<any>> {
  id: string
  columns: readonly C[]
  width?: Size
  virtualX?: boolean
  laneHeader?: string
  columnBorderSide?: ColumnBorderSide
  dividerAfter?: DividerSpec
  // Where paper starts inside a pane that is wider than its share. Without it,
  // paper shows what the screen was scrolled to.
  printStart?: number
}
// Stable callbacks for content that watches its own size. Clear a value with
// null or undefined when the element leaves.
export interface Reporter {
  reportWidth: (width: number | null | undefined) => void
  reportHeight: (height: number | null | undefined) => void
}
export interface Surface {
  x: Axis
  y: Axis
  clipX: Slice
  clipY: Slice
  columns: Range
  rows: Range
  print: boolean
  columnBorderSide: ColumnBorderSide
  rowBorderSide: RowBorderSide
  isNarrow: boolean
  // Every pane's columns, for content that adapts to the whole grid. Missing
  // until they are measured. Paper only has them in a bare grid.
  layout?: Layout
}
export function surface(
  x: Axis,
  y: Axis,
  columns: Range,
  rows: Range,
  print: boolean,
  shared: Pick<Surface, 'columnBorderSide' | 'rowBorderSide' | 'isNarrow' | 'layout'>,
  crop = true,
): Surface {
  return {
    ...shared,
    x,
    y,
    columns,
    rows,
    print,
    clipX: new Slice(x, crop ? columns : { start: 0, end: x.count }),
    clipY: new Slice(y, crop ? rows : { start: 0, end: y.count }),
  }
}
export type Track<P extends PaneSpec<ColumnSpec<any>>> = {
  pane: P
  x: Axis
  channel: Channel
  offset: number
  width: number
  filler: number
  range: Range
  side: ColumnBorderSide
  // Thickness of the strip after this pane. The last pane has no neighbor to separate.
  divider: number
}
export type Cursor = { section: string; key: string; col: number }

export function cellId(uid: string, section: string, key: string, col: number) {
  return uid + '-' + encodeURIComponent(JSON.stringify([section, key, col]))
}

// A shared line belongs to the track that keeps it. Resolve the endpoints in
// the full logical axis, so a scrolled window never invents or drops an edge.
export function edge<S extends ColumnBorderSide | RowBorderSide>(side: S, lo: number, hi: number, count: number) {
  const inside = side === 'start' || side === 'top' ? lo > 0 : hi < count
  return inside ? side : ''
}

// On paper one cell carries both lines. The head and foot keep the section
// frame there too, because a table section has no box of its own.
export function printEdge(
  t: Pick<Track<any>, 'side' | 'x'>,
  side: RowBorderSide,
  kind: 'head' | 'body' | 'foot',
  divided: boolean,
  cell: { row: number; rowSpan?: number; rows: number; col: number; colSpan?: number },
) {
  const { row, rowSpan = 1, rows, col, colSpan = 1 } = cell
  return [
    edge(t.side, col, col + colSpan, t.x.count),
    edge(side, row, row + rowSpan, rows),
    kind === 'head' && !divided && row + rowSpan === rows && 'bottom',
    kind === 'foot' && !row && 'top',
  ]
    .filter(Boolean)
    .join(' ')
}

// Each merged column scrolls through its own items. Ordinary neighbors share a
// subrow, which owns the horizontal line under all of them.
export type ListSpec<C> = { key: string; start: number; end: number; merged?: C }
export function partition<C>(columns: readonly C[], spans: Map<C, unknown>) {
  const lists: ListSpec<C>[] = []
  let fields = 0
  columns.forEach((c, i) => {
    const last = lists[lists.length - 1]
    if (spans.has(c)) lists.push({ key: 'merged-' + (c as ColumnSpec<any>).id, start: i, end: i + 1, merged: c })
    else if (last && !last.merged) last.end++
    else lists.push({ key: 'fields-' + fields++, start: i, end: i + 1 })
  })
  return lists
}

export interface RowClassArg<R> {
  row: R
  rowKey: string | number
  rowIndex: number
  isNarrow: boolean
  merge?: { columnKey: string; key: string | number; rowSpan: number }
}
export type RowClass<R> = string | ((arg: RowClassArg<R>) => string)
export function rowClass<R, C extends ColumnSpec<R>>(
  value: RowClass<R> | undefined,
  rows: readonly R[],
  keys: { raw: (string | number)[] },
  i: number,
  span: number,
  isNarrow: boolean,
  merged?: C,
) {
  if (typeof value !== 'function') return value ?? ''
  const key = merged?.mergeBy?.(rows[i])
  return (
    value({
      row: rows[i],
      rowKey: keys.raw[i],
      rowIndex: i,
      isNarrow,
      merge: merged && key !== undefined ? { columnKey: merged.id, key, rowSpan: span } : undefined,
    }) ?? ''
  )
}

// The decisions a host cannot make from its props alone. The controller solves
// them together and replaces the whole object.
export interface Geometry {
  // Unknown until the grid has been measured. Never a provisional number.
  width?: number
  // Every row height comes from content that has reported at least once.
  ready?: boolean
  gutter: number
  horizontal: number
  bounded: boolean
  // The body at the bottom, beside the scrollbars, and whether it can have its own.
  lastBody?: string
  native: boolean
  fits: { [column: string]: number }
  dividers: { [pane: string]: number }
  heights: { [section: string]: number }
  // On paper, how far each section is from the top of the grid.
  tops: { [section: string]: number }
}
export const unmeasured: Geometry = {
  gutter: 0,
  horizontal: 0,
  bounded: false,
  native: false,
  fits: {},
  dividers: {},
  heights: {},
  tops: {},
}
// One mode for the whole grid, from its given width. Scrollbars and labels
// inside can't change that width, so they can't flip the mode back.
export function isNarrow({ width }: Geometry, narrowAt: number | undefined) {
  return width !== undefined && narrowAt !== undefined && width <= narrowAt
}
export const fitKey = (pane: string, column: string) => JSON.stringify([pane, column])
// Stand-ins before the first measurement, such as in a server response.
const provisional = { width: 800, height: 600, fit: 60 }

// Panes whose divider takes its thickness from the theme.
export function fitStrips<P extends PaneSpec<any>>(panes: readonly P[]) {
  return panes.slice(0, -1).filter((p) => p.dividerAfter && (p.dividerAfter.size ?? 'fit') === 'fit')
}
export function buildLayout<P extends PaneSpec<ColumnSpec<any>>>(
  panes: readonly P[],
  channels: Channel[],
  geometry: Geometry,
  previous?: Map<string, Axis>,
) {
  if (!panes.length || new Set(panes.map((p) => p.id)).size !== panes.length)
    throw Error('Give each pane a unique id')
  const { width: outer = provisional.width, dividers, bounded, gutter } = geometry
  const strips = panes.map((p, i) => {
    const size = i + 1 < panes.length && p.dividerAfter ? (p.dividerAfter.size ?? 'fit') : 0
    return size === 'fit' ? (dividers[p.id] ?? 1) : size
  })
  const fillers = panes.map((_, i) => (i === panes.length - 1 && bounded ? gutter : 0))
  const columns = panes.map((p) => ({
    sizes: p.columns.map((c) => c.width ?? { min: 60 }),
    fits: p.columns.map((c) => (isFit(c.width) ? (geometry.fits[fitKey(p.id, c.id)] ?? provisional.fit) : 0)),
  }))
  const widths = distribute(
    panes.map((p) => p.width),
    outer - strips.reduce((a, b) => a + b, 0),
    columns.map(({ sizes, fits }, i) => sizes.reduce<number>((n, s, j) => n + basis(s, 0, fits[j]), fillers[i])),
  )
  let offset = 0
  const tracks = panes.map((pane, i) => {
    if (!pane.columns.length || new Set(pane.columns.map((c) => c.id)).size !== pane.columns.length)
      throw Error('Give each column a unique id in ' + pane.id)
    const width = widths[i]
    const filler = fillers[i]
    // Fixed neighbors can leave nothing for a growing column. It still exists.
    let x = new Axis(
      distribute(columns[i].sizes, Math.max(1, width - filler), columns[i].fits).map((n) => Math.max(1, n)),
    )
    // An untouched pane keeps its axis, so its lanes don't draw again.
    const old = previous?.get(pane.id)
    if (old?.same(x)) x = old
    previous?.set(pane.id, x)
    const side = pane.columnBorderSide ?? ('start' as const)
    const track = { pane, width, x, offset, filler, channel: channels[i], side, divider: strips[i] }
    offset += pane.laneHeader ? 1 : x.count
    return track
  })
  return { tracks, cols: offset, width: outer }
}

export function laneKind(view?: { rowLane?: unknown; columnLane?: unknown; paneLane?: unknown }) {
  return view?.rowLane ? 'row' : view?.columnLane ? 'column' : view?.paneLane ? 'pane' : 'cells'
}
export interface Layout {
  // The whole grid, and the visible width of each pane without a scrollbar.
  width: number
  panes: { [pane: string]: { width: number; x: Axis } }
  // The visible height of each section that shares the grid's height.
  heights: { [section: string]: number }
}
// Equal panes in a new array keep the last result. A consumer can store it in
// the state that builds its panes.
export function layoutCache() {
  let last: Layout | undefined
  return ({ tracks, width }: { tracks: Omit<Track<PaneSpec<any>>, 'range'>[]; width: number }, heights: Layout['heights']) => {
    const panes = Object.fromEntries(tracks.map((t) => [t.pane.id, { width: t.width - t.filler, x: t.x }]))
    const ids = Object.keys(panes)
    const same =
      last?.width === width &&
      JSON.stringify(last.heights) === JSON.stringify(heights) &&
      ids.join('\0') === Object.keys(last.panes).join('\0') &&
      ids.every((id) => last!.panes[id].width === panes[id].width && last!.panes[id].x.same(panes[id].x))
    return same ? last! : (last = { width, panes, heights })
  }
}

export function dividerClass(divider: DividerSpec | undefined, id: string, kind: SectionKind) {
  const value = divider?.className
  return (typeof value === 'function' ? value({ id, kind }) : value) ?? ''
}

// The visible height of a section, or undefined when it follows its content.
export function limitOf(height: Height | undefined, natural: number, fill: boolean, shared?: number) {
  if (typeof height !== 'object') return height
  if (shared !== undefined) return shared
  const { min = 0, max = Infinity } = height
  return Math.max(min, Math.min(max, natural, fill ? provisional.height : Infinity))
}
export function exceeds(limit: number | undefined, natural: number) {
  return limit !== undefined && natural > limit + 0.5
}
export function overflowsX(t: Pick<Track<PaneSpec<ColumnSpec<any>>>, 'x' | 'filler' | 'width'>) {
  return t.x.total + t.filler > t.width + 0.5
}

// Only the bottom end pane can expose both native bars without moving a shared rail.
export function scrollControls(
  tracks: Pick<Track<PaneSpec<ColumnSpec<any>>>, 'x' | 'filler' | 'width'>[],
  { horizontal, lastBody, native }: Pick<Geometry, 'horizontal' | 'lastBody' | 'native'>,
) {
  const first = tracks.findIndex(overflowsX)
  const nativeBody = native && first === tracks.length - 1 ? lastBody : undefined
  return { nativeBody, railHeight: first < 0 ? 0 : nativeBody ? horizontal : horizontal || 10 }
}

export function rangeOf(t: Omit<Track<PaneSpec<ColumnSpec<any>>>, 'range'>, print: boolean) {
  return t.channel.buffer.read(t.x, t.channel.position, t.width, !!t.pane.virtualX && !print)
}
export function focusModel(registry: Registry, cursor: Cursor | undefined, cols: number) {
  const bodies = registry.ordered.filter((s) => !s.header && s.count)
  const valid = cursor && bodies.find((s) => s.id === cursor.section && s.find(cursor.key) >= 0)
  const active =
    valid && cursor && cursor.col < cols
      ? cursor
      : bodies.length
        ? { section: bodies[0].id, key: bodies[0].key(0), col: 0 }
        : undefined

  return { bodies, active }
}
export function keyboard(
  uid: string,
  registry: Registry,
  cols: number,
  direction: string,
  cells: boolean,
  root: HTMLElement,
  e: KeyboardEvent,
) {
  const bodies = registry.ordered.filter((s) => !s.header && s.count)
  // A section can commit after the parent when its window changes. Only hand
  // focus across if the user is still on the cell that initiated the move.
  function transfer(source: HTMLElement, to: Cursor) {
    const ticket = (moves.get(root) ?? 0) + 1
    moves.set(root, ticket)
    const ident = cellId(uid, to.section, to.key, to.col)
    function commit(remaining: number) {
      if (moves.get(root) !== ticket || document.activeElement !== source) return
      const target = document.getElementById(ident)
      if (target && root.contains(target)) target.focus({ preventScroll: true })
      else if (remaining) requestAnimationFrame(() => commit(remaining - 1))
    }
    commit(3)
  }

  const target = e.target as HTMLElement
  const element = target.closest<HTMLElement>('[data-fg-col]')
  if (!element || !cells || e.altKey || e.metaKey) return
  if (target !== element) {
    if (e.key === 'Escape') {
      e.preventDefault()
      element.focus()
    }
    return
  }
  let row = Number(element.dataset.fgRow)
  let col = Number(element.dataset.fgCol)
  let pos = bodies.findIndex((s) => s.id === element.dataset.fgSection)
  if (pos < 0) return
  const delta = direction === 'rtl' ? -1 : 1
  switch (e.key) {
    case 'ArrowLeft':
      col -= delta
      break
    case 'ArrowRight':
      col += delta
      break
    case 'ArrowDown':
      row += Number(element.getAttribute('aria-rowspan') || 1)
      break
    case 'ArrowUp':
      row--
      break
    case 'Home':
      col = 0
      if (e.ctrlKey) {
        pos = 0
        row = 0
      }
      break
    case 'End':
      col = cols - 1
      if (e.ctrlKey) {
        pos = bodies.length - 1
        row = bodies[pos].count - 1
      }
      break
    case 'Enter':
    case 'F2': {
      const action = element.querySelector<HTMLElement>('button,a[href],input,select,textarea,[tabindex]')
      if (action) {
        e.preventDefault()
        action.focus()
      }
      return
    }
    default:
      return
  }
  e.preventDefault()
  if (row < 0 && pos > 0) row = bodies[--pos].count - 1
  else if (row >= bodies[pos].count && pos + 1 < bodies.length) {
    pos++
    row = 0
  }
  const section = bodies[pos]
  if (col < 0 || col >= cols || row < 0 || row >= section.count) return
  const dest = section.reveal(row, col)
  transfer(element, { section: section.id, key: section.key(dest), col })
}
const moves = new WeakMap<HTMLElement, number>()

export function rowKeys<R>(rows: readonly R[], rowKey: keyof R | ((row: R) => string | number), id: string) {
  const raw = rows.map((r) => (typeof rowKey === 'function' ? rowKey(r) : r[rowKey]) as string | number)
  const list = raw.map(String)
  const byKey = new Map(list.map((k, i) => [k, i]))
  if (byKey.size !== rows.length) throw Error('Duplicate row key in ' + id)
  return { list, raw, byKey }
}
export function merges<R, C extends ColumnSpec<R>>(
  rows: readonly R[],
  head: boolean,
  panes: readonly PaneSpec<C>[],
) {
  const all = new Map<C, ReturnType<typeof runs>>()
  if (!head)
    for (const pane of panes) for (const c of pane.columns) if (c.mergeBy) all.set(c, runs(rows, c.mergeBy))
  return all
}
export function revealCell<C extends ColumnSpec<any>>(
  tracks: Track<PaneSpec<C>>[],
  y: Axis,
  channel: Channel,
  height: number | undefined,
  rowLabel: string | undefined,
  spans: Map<C, ReturnType<typeof runs>>,
  row: number,
  col: number,
) {
  const t = tracks.filter((t) => t.offset <= col).pop()!
  const j = col - t.offset
  if (!rowLabel && height) scrollIntoView(y, row, channel, height)
  if (!t.pane.laneHeader) scrollIntoView(t.x, j, t.channel, t.width - t.filler)
  return spans.get(t.pane.columns[j])?.start[row] ?? row
}

// Keep cell arguments identical until something in them changes, so a layout
// commit doesn't replay unchanged content.
type Item<R, C> = { row: R; index: number; column: C; isNarrow: boolean } & Partial<Reporter>
export function itemCache<R, C extends { id: string }>(isNarrow: boolean) {
  const items = new Map<string, Item<R, C>>()
  let limit = 1000
  // Panes can share their column objects, but every cell reports for itself.
  const keyOf = (pane: string, column: C, rowKey: string) => pane + '\0' + column.id + '\0' + rowKey
  function read(column: C, pane: string, rowKey: string, row: R, index: number, reporter?: Reporter) {
    const key = keyOf(pane, column, rowKey)
    let item = items.get(key)
    if (!item || item.column !== column || item.row !== row || item.index !== index)
      items.set(key, (item = { row, index, column, isNarrow, ...reporter }))
    return item
  }
  // Scrolling visits any number of cells. Now and then, forget the ones that
  // are no longer drawn, along with the content that belongs to them.
  function trim(ports: { t: { pane: { id: string } }; lists: List<C>[] }[], keys: readonly string[]) {
    if (items.size <= limit) return
    const drawn = new Set<string>()
    for (const { t, lists } of ports)
      for (const { rows } of lists)
        for (const { cells } of rows) for (const { column, i } of cells) drawn.add(keyOf(t.pane.id, column, keys[i]))
    for (const key of items.keys()) if (!drawn.has(key)) items.delete(key)
    limit = Math.max(1000, items.size * 2)
  }
  return { read, trim }
}

// Content that belongs to an unchanged owner, such as one item or one surface.
export function ownedCache<V>() {
  const made = new WeakMap<object, Map<string, V>>()
  return (owner: object, key: string, make: () => V) => {
    let values = made.get(owner)
    if (!values) made.set(owner, (values = new Map()))
    if (!values.has(key)) values.set(key, make())
    return values.get(key)!
  }
}

// Lane arguments for hosts that compare them. The surface, the row or column and
// its position all have to match.
export function laneCache() {
  const made = new WeakMap<Surface, Map<string, any>>()
  function read<T extends object, E extends object>(area: Surface, key: string, own: T, extra?: () => E) {
    let items = made.get(area)
    if (!items) made.set(area, (items = new Map()))
    let item = items.get(key)
    if (!item || (Object.keys(own) as (keyof T)[]).some((k) => item[k] !== own[k]))
      items.set(key, (item = { ...area, ...own, ...extra?.() }))
    return item as Surface & T & E
  }
  // Equal geometry keeps its surface, even after all of its rows are replaced.
  function retain(area: Surface, has: (key: string) => boolean) {
    const items = made.get(area)
    for (const key of items?.keys() ?? []) if (!has(key)) items!.delete(key)
  }
  return { read, retain }
}

// Whether a row that kept its key was replaced by different data.
export function rowChanges<R>(old: { rows: readonly R[]; keys: ReturnType<typeof rowKeys> }, now: typeof old) {
  return (key: string) => {
    const [a, b] = [old, now].map(({ rows, keys }) => rows[keys.byKey.get(key) ?? -1]) as any[]
    if (a === b || !a || !b) return false
    const names = Object.keys(b)
    return names.length !== Object.keys(a).length || names.some((k) => a[k] !== b[k])
  }
}
