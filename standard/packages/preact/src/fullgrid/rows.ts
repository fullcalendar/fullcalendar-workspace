/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { Axis, isFit, type runs } from './core'
import { cellGroup, laneGroup, ruleGroup, sideGroup, type Meter } from './measure'
import { edge, partition, type ColumnSpec, type Layout, type PaneSpec, type RowBorderSide } from './model'

// Uniform rows are all as tall as the tallest one needs. With `content`, or at
// least `min` pixels, the browser sizes the rows and the grid reads the result. That
// goes for a single row, or for the cells of a grid with a single pane.
export type RowHeight<R> = number | 'auto' | 'uniform' | 'content' | { min: number } | ((row: R, index: number) => number)
// A minimum can depend on the width of the grid.
export type RowSize<R> = RowHeight<R> | { min: number | ((layout: Layout) => number) }
export const sized = <R>(height: RowSize<R>, layout: Layout | undefined): RowHeight<R> =>
  typeof height !== 'object' ? height : typeof height.min === 'number' ? (height as { min: number }) : { min: layout ? height.min(layout) : 0 }
export const isFlow = (height: RowHeight<any>): height is 'content' | { min: number } =>
  height === 'content' || typeof height === 'object'
// Rows in normal flow, one below the other. A section with lanes or several panes
// has everything in the space of its only row, as do columns with merged cells.
export const isStack = ({ rowHeight, panes, kind, paper }: Pick<RowInput<any, any>, 'rowHeight' | 'panes' | 'kind' | 'paper'>, head: boolean) =>
  isFlow(rowHeight) && !paper && !head && panes.length === 1 && kind(panes[0].id) === 'cells' && !panes[0].columns.some((c) => c.mergeBy)
export type Spans<C> = Map<C, ReturnType<typeof runs>>
export type LaneKind = 'cells' | 'row' | 'column' | 'pane' | 'tiers'
export interface RowInput<R, C extends ColumnSpec<R>> {
  id: string
  rows: readonly R[]
  keys: { list: string[]; byKey: Map<string, number> }
  panes: readonly PaneSpec<C>[]
  kind: (pane: string) => LaneKind
  spans: Spans<C>
  rowHeight: RowHeight<R>
  estimate: number
  side: RowBorderSide
  // The content draws its own borders.
  bare?: boolean
  // Any number of rows can be as tall as their content there.
  paper?: boolean
  // The browser stacks the rows. See isStack.
  stack?: boolean
  // Whether rows without a measurement can take the height of the ones measured last.
  // That moves everything below them, so not while someone scrolls.
  learns?: () => boolean
}

// Complete outer height per row. Each pane adds its own surviving border to
// its own tallest content before panes compete, so a thick line in one pane
// never pads a tall label in another.
export function naturalRows<R, C extends ColumnSpec<R>>(input: RowInput<R, C>, meter: Meter, guess?: Guess) {
  const { id, rows, keys, panes, spans, rowHeight, side } = input
  let { estimate } = input
  const count = rows.length
  if (isFlow(rowHeight)) {
    if (count > 1 && !input.paper && !input.stack) throw Error('Only a single row, or unmerged cells in a single pane, can take the height of their content')
    const boxes = meter.group(id, 'flow')
    const least = rowHeight === 'content' ? estimate : rowHeight.min || estimate
    return rows.map((_, i) => boxes.get(input.stack ? keys.list[i] : '')?.height || least)
  }
  if (!isAuto(rowHeight))
    return rows.map((row, i) => (typeof rowHeight === 'function' ? rowHeight(row, i) : (rowHeight as number)))
  const heights = new Array<number>(count).fill(0)
  const merged: { start: number; span: number; height: number }[] = []
  for (const pane of panes) {
    if (input.kind(pane.id) === 'row') {
      const rule = meter.group(id, ruleGroup(pane.id, 'lane')).get('')?.height ?? 0
      for (const [key, box] of meter.group(id, laneGroup(pane.id))) {
        const i = keys.byKey.get(key)
        if (i !== undefined) heights[i] = Math.max(heights[i], box.height + (edge(side, i, i + 1, count) ? rule : 0))
      }
    }
    if (input.kind(pane.id) !== 'cells') {
      // Lanes can report for the rows and columns they cover.
      for (const column of pane.columns)
        for (const [key, box] of meter.group(id, cellGroup(pane.id, column.id))) {
          const i = keys.byKey.get(key)
          if (i !== undefined) heights[i] = Math.max(heights[i], box.height)
        }
      continue
    }
    for (const list of partition(pane.columns, spans)) {
      const rule = meter.group(id, ruleGroup(pane.id, list.key)).get('')?.height ?? 0
      const run = list.merged && spans.get(list.merged)
      for (const column of pane.columns.slice(list.start, list.end))
        for (const [key, box] of meter.group(id, cellGroup(pane.id, column.id))) {
          const start = keys.byKey.get(key)
          if (start === undefined || (run && run.start[start] !== start)) continue
          const span = run?.span[start] ?? 1
          const height = box.height + (edge(side, start, start + span, count) ? rule : 0)
          if (span > 1) merged.push({ start, span, height })
          else heights[start] = Math.max(heights[start], height)
        }
    }
  }
  if (guess && rowHeight === 'auto') estimate = guess.read(keys, heights, input) ?? estimate
  const sizes = heights.map((n) => n || estimate)
  // Settle inner groups first, so an outer label only adds what is still missing.
  for (const { start, span, height } of merged.sort((a, b) => a.span - b.span)) {
    let missing = height
    for (let i = start; i < start + span; i++) missing -= sizes[i]
    if (missing > 0) for (let i = start; i < start + span; i++) sizes[i] += missing / span
  }
  if (rowHeight !== 'uniform') return sizes
  // An estimate doesn't count once some row has content.
  const known = heights.some(Boolean)
  const tallest = sizes.reduce((max, n, i) => (known && !heights[i] ? max : Math.max(max, n)), 0)
  return sizes.map(() => tallest)
}
// Most rows look like the ones near them. With their height the scrollbar
// hardly changes while more rows come into view.
class Guess {
  private recent: string[] = []
  private measured = new Set<string>()
  private value?: number
  private last?: number
  // A better estimate is waiting for the scrolling to end.
  get owed() {
    return this.value !== this.last
  }
  read({ list, byKey }: RowInput<any, any>['keys'], heights: number[], { learns }: Pick<RowInput<any, any>, 'learns'>) {
    const old = this.measured
    this.measured = new Set()
    heights.forEach((height, i) => {
      if (!height) return
      this.measured.add(list[i])
      if (!old.has(list[i])) this.recent.push(list[i])
    })
    this.recent = this.recent.filter((key) => this.measured.has(key)).slice(-30)
    const sorted = this.recent.map((key) => heights[byKey.get(key)!]).sort((a, b) => a - b)
    this.last = sorted.length ? sorted[sorted.length >> 1] : this.value
    if (learns?.()) this.value = this.last
    return this.value
  }
}
// Uniform rows have no size at all until their content has one.
export const isKnown = <R, C extends ColumnSpec<R>>({ id, rows, panes, rowHeight, stack }: RowInput<R, C>, meter: Meter) =>
  (stack && meter.group(id, 'flow').size > 0) ||
  (!stack && rowHeight !== 'uniform') ||
  !rows.length ||
  panes.some((pane) =>
    [laneGroup(pane.id), ...pane.columns.map((c) => cellGroup(pane.id, c.id))].some((group) =>
      Array.from(meter.group(id, group).values()).some((box) => box.height > 0),
    ),
  )
export const isAuto = (height: RowHeight<any>) => height === 'auto' || height === 'uniform'

// Keep the previous axis when no edge moved. Its identity decides whether a
// section has to render again.
export function rowSolver<R, C extends ColumnSpec<R>>(meter: Meter) {
  let last: { input: RowInput<R, C>; revision: number; axis: Axis } | undefined
  const guess = new Guess()
  return (input: RowInput<R, C>) => {
    const revision = meter.revision(input.id)
    if (
      last &&
      last.revision === revision &&
      !(guess.owed && input.learns?.()) &&
      (Object.keys(input) as (keyof RowInput<R, C>)[]).every((k) => k === 'kind' || last!.input[k] === input[k]) &&
      input.panes.every((p) => input.kind(p.id) === last!.input.kind(p.id))
    )
      return last.axis
    const sizes = naturalRows(input, meter, guess)
    // Rows fill the viewport, so their height alone can't tell whether they fit in it.
    const past = input.stack ? meter.group(input.id, 'past').get('')?.height : undefined
    const next = new Axis(sizes, past !== undefined && past < 0.5 ? 1 : undefined)
    const axis = last?.axis.same(next) ? last.axis : next
    last = { input, revision, axis }
    return axis
  }
}

// Fill an assigned height once, after the natural heights are settled. The
// natural axis alone decides whether the body scrolls.
export type ExpandRows<R> = boolean | ((row: R, index: number) => boolean)
export function rowExpander<R>() {
  let last: Axis | undefined
  return (natural: Axis, limit: number | undefined, expand: ExpandRows<R> | undefined, rows: readonly R[]) => {
    const surplus = (limit ?? 0) - natural.total
    if (!expand || surplus < 0.01) return natural
    const able = rows.map((row, i) => (typeof expand === 'function' ? expand(row, i) : true))
    const count = able.filter(Boolean).length
    if (!count) return natural
    const next = new Axis(
      able.map((on, i) => natural.edge(i + 1) - natural.edge(i) + (on ? surplus / count : 0)),
    )
    return (last = last?.same(next) ? last : next)
  }
}

// Empty copies of border owners. Each picks a track whose line survives, from
// the real data, so a class callback sees an ordinary record.
export type Probe<C> = {
  group: string
  axis: 'x' | 'y'
  edge: string
  index: number
  span: number
} & ({ kind: 'subrow'; merged?: C } | { kind: 'lane' } | { kind: 'cell'; className: string })
export function borderProbes<R, C extends ColumnSpec<R>>(
  input: RowInput<R, C>,
  pane: PaneSpec<C>,
  classOf: (column: C, pane: string) => string,
): Probe<C>[] {
  const { rows, spans, side } = input
  const kind = input.kind(pane.id)
  const probes: Probe<C>[] = []
  if (input.bare) return probes
  const auto = isAuto(input.rowHeight)
  const across = (group: string, index: number, span: number, owner: { kind: 'subrow'; merged?: C } | { kind: 'lane' }) => {
    if (index < rows.length && edge(side, index, index + span, rows.length))
      probes.push({ group, axis: 'y', edge: side, index, span, ...owner })
  }
  if (auto && kind === 'row')
    across(ruleGroup(pane.id, 'lane'), side === 'bottom' ? 0 : 1, 1, { kind: 'lane' })
  if (auto && kind === 'cells')
    for (const list of partition(pane.columns, spans)) {
      const run = list.merged && spans.get(list.merged)
      const index = side === 'bottom' ? 0 : (run?.span[0] ?? 1)
      across(ruleGroup(pane.id, list.key), index, run?.span[index] ?? 1, { kind: 'subrow', merged: list.merged })
    }
  if (kind === 'cells' && rows.length && pane.columns.length > 1) {
    const classes = new Set(pane.columns.filter((c) => isFit(c.width)).map((c) => classOf(c, pane.id)))
    for (const className of classes)
      probes.push({
        group: sideGroup(pane.id, className),
        axis: 'x',
        edge: pane.columnBorderSide ?? 'start',
        index: 0,
        span: 1,
        kind: 'cell',
        className,
      })
  }
  return probes
}
