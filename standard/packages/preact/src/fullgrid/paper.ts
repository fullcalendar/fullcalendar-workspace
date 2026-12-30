/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { isFit, type Size, type runs } from './core'
import type { ColumnSpec, PaneSpec, Track } from './model'

// A printed bare grid. Every row is a table row with a single cell, so pages
// repeat the head, and a flex row inside that sizes the panes. Nobody knows the
// width of the paper, so widths keep their pixels and their share of it apart.
export interface Dim {
  px: number
  share: number
}
export const css = ({ px, share }: Dim) => `calc(${+(share * 100).toFixed(4)}% + ${+px.toFixed(3)}px)`
const add = (a: Dim, b: Dim, n = 1): Dim => ({ px: a.px + b.px * n, share: a.share + b.share * n })
const full: Dim = { px: 0, share: 1 }
// The same width, as part of what is left beside the space already taken.
export function beside(dim: Dim, taken: Dim): Dim {
  const share = dim.share / (1 - taken.share || 1)
  return { px: dim.px + share * taken.px, share }
}

type AnyPane = PaneSpec<ColumnSpec<any>>
type Tracks<P extends AnyPane> = readonly Track<P>[]
function grows(size: Size | undefined) {
  if (size === undefined) return 1
  return typeof size === 'object' ? (size.grow ?? (size.basis === undefined ? 1 : 0)) : 0
}
// Pixels and labels keep their size, a percentage keeps its share, and the
// growing panes divide whatever is left.
export function paneDims(tracks: Tracks<AnyPane>): Dim[] {
  const room: Dim = { px: -tracks.reduce((n, t) => n + t.divider, 0), share: 1 }
  const sizes = tracks.map(({ pane }) => grows(pane.width))
  const total = sizes.reduce((a, b) => a + b, 0)
  const fixed = tracks.map(({ pane, width }, i): Dim => {
    if (sizes[i]) return { px: 0, share: 0 }
    const basis = typeof pane.width === 'object' ? pane.width.basis : pane.width
    if (typeof basis !== 'string' || isFit(basis)) return { px: width, share: 0 }
    const share = parseFloat(basis) / 100
    return { px: room.px * share, share }
  })
  const rest = fixed.reduce((left, dim) => add(left, dim, -1), room)
  return fixed.map((dim, i) => (sizes[i] ? { px: (rest.px * sizes[i]) / total, share: (rest.share * sizes[i]) / total } : dim))
}

// Columns that can't shrink keep the size and position they have on screen, and
// the pane crops them. It has to show all of its columns if one can merge.
export function canvas({ x, pane, width, filler, channel }: Track<AnyPane>) {
  if (pane.columns.some((c) => c.mergeBy)) return
  const room = width - filler
  if (x.total <= room + 0.5 && !pane.columns.every((c) => typeof c.width === 'number')) return
  const start = Math.max(0, Math.min(pane.printStart ?? channel.position, x.total - room))
  return { width: x.total + 'px', marginInlineStart: -start + 'px' }
}

export type PaperCell<C, P extends AnyPane> = {
  key: string
  t: Track<P>
  width: string
  // A cell of this column, or else a lane or everything a pane crops.
  column?: C
  j: number
  // This cell can cover several columns.
  wide?: boolean
}
// Neighbors from the same pane, so a row can wrap them.
export function paneRuns<C extends ColumnSpec<any>, P extends AnyPane>(cells: PaperRow<C, P>['cells']) {
  const out: PaperRow<C, P>['cells'][] = []
  for (const cell of cells) {
    const last = out[out.length - 1]?.[0]
    if (last && 't' in cell && 't' in last && cell.t === last.t && !cell.column?.mergeBy && !last.column?.mergeBy) out[out.length - 1].push(cell)
    else out.push([cell])
  }
  return out
}
export type PaperRow<C, P extends AnyPane> = {
  i: number
  span: number
  cells: (PaperCell<C, P> | { key: string; divider: P; width: string })[]
  // The rows beside a merged cell, and the width they share.
  rows?: PaperRow<C, P>[]
  width?: string
}
// Merged cells reach over the rows beside them, from the outermost column in.
// Only the leading columns can merge, because the rest of a row stays together.
export function paperRows<C extends ColumnSpec<any>, P extends PaneSpec<C>>(
  tracks: Tracks<P>,
  count: number,
  cells: (pane: string) => boolean,
  spans: Map<C, ReturnType<typeof runs>>,
  // For each column, the one whose cell covers it.
  covers: (pane: string, row: number) => readonly number[] | undefined = () => undefined,
): PaperRow<C, P>[] {
  const dims = paneDims(tracks)
  const slots = tracks.flatMap((t, n) => {
    const id = t.pane.id
    const own = cells(id) && !canvas(t)
      ? t.pane.columns.map((column, j) => {
          const part = (t.x.edge(j + 1) - t.x.edge(j)) / t.x.total
          return { key: id + '-' + column.id, t, column, j, dim: { px: dims[n].px * part, share: dims[n].share * part } }
        })
      : [{ key: id, t, column: undefined, j: 0, dim: dims[n] }]
    return t.divider > 0 ? [...own, { key: 'after-' + id, divider: t.pane, dim: { px: t.divider, share: 0 } }] : own
  })
  type Slot = (typeof slots)[number] & { wide?: boolean }
  function widen(list: Slot[], i: number) {
    const out: Slot[] = []
    for (const slot of list) {
      const last = out[out.length - 1]
      const start = 'column' in slot && slot.column && covers(slot.t.pane.id, i)
      if (start && start[slot.j] !== slot.j) last.dim = add(last.dim, slot.dim)
      else out.push(start ? { ...slot, wide: true } : slot)
    }
    return out
  }
  function build(from: number, to: number, lead: number, taken: Dim): PaperRow<C, P>[] {
    const place = ({ dim, ...slot }: (typeof slots)[number]) => ({ ...slot, width: css(beside(dim, taken)) })
    const first = slots[lead]
    const run = 'column' in first && first.column && spans.get(first.column)
    const rows: PaperRow<C, P>[] = []
    for (let i = from; i < to; ) {
      const span = run ? Math.min(to, run.start[i] + run.span[run.start[i]]) - i : 1
      if (run) {
        const next = add(taken, first.dim)
        const width = css(beside(add(full, next, -1), taken))
        rows.push({ i, span, cells: [place(first)], rows: slots[lead + 1] && build(i, i + span, lead + 1, next), width })
      } else rows.push({ i, span, cells: widen(slots.slice(lead), i).map(place) })
      i += span
    }
    return rows
  }
  return build(0, count, 0, { px: 0, share: 0 })
}
