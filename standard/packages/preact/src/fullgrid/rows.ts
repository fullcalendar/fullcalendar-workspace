/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { Axis, isFit, type runs } from './core'
import { cellGroup, laneGroup, ruleGroup, sideGroup, type Meter } from './measure'
import { edge, partition, type ColumnSpec, type PaneSpec, type RowBorderSide } from './model'

// Uniform rows are all as tall as the tallest one needs. With `content` the
// browser sizes the section's only row, and the grid reads the result.
export type RowHeight<R> = number | 'auto' | 'uniform' | 'content' | ((row: R, index: number) => number)
export type Spans<C> = Map<C, ReturnType<typeof runs>>
export type LaneKind = 'cells' | 'row' | 'column' | 'pane'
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
}

// Complete outer height per row. Each pane adds its own surviving border to
// its own tallest content before panes compete, so a thick line in one pane
// never pads a tall label in another.
export function naturalRows<R, C extends ColumnSpec<R>>(input: RowInput<R, C>, meter: Meter) {
  const { id, rows, keys, panes, spans, rowHeight, estimate, side } = input
  const count = rows.length
  if (rowHeight === 'content') {
    if (count > 1 && !input.paper) throw Error('Only a single row can take the height of its content')
    return rows.map(() => meter.group(id, 'flow').get('')?.height || estimate)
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
// Uniform rows have no size at all until their content has one.
export const isKnown = <R, C extends ColumnSpec<R>>({ id, rows, panes, rowHeight }: RowInput<R, C>, meter: Meter) =>
  rowHeight !== 'uniform' ||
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
  let last: { input: RowInput<R, C>; revision: number; sizes: number[]; axis: Axis } | undefined
  return (input: RowInput<R, C>) => {
    const revision = meter.revision(input.id)
    if (
      last &&
      last.revision === revision &&
      (Object.keys(input) as (keyof RowInput<R, C>)[]).every((k) => k === 'kind' || last!.input[k] === input[k]) &&
      input.panes.every((p) => input.kind(p.id) === last!.input.kind(p.id))
    )
      return last.axis
    const sizes = naturalRows(input, meter)
    const axis =
      last && last.sizes.length === sizes.length && sizes.every((n, i) => Math.abs(n - last!.sizes[i]) < 0.01)
        ? last.axis
        : new Axis(sizes)
    last = { input, revision, sizes, axis }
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

// Hold the row at the top of the viewport while the heights above it settle.
export function anchor(old: Axis, next: Axis, position: number) {
  if (old === next || position <= 0 || old.count !== next.count || position >= old.total) return position
  const i = old.index(position)
  return next.edge(i) + Math.min(position - old.edge(i), next.edge(i + 1) - next.edge(i))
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
  classOf: (column: C) => string,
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
    const classes = new Set(pane.columns.filter((c) => isFit(c.width)).map(classOf))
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
