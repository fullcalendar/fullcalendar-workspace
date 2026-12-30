/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
export type Basis = number | `${number}%` | 'fit'
export type Size = Basis | { basis?: Basis; min?: number; grow?: number; max?: number }
export type Range = { start: number; end: number }

export function isFit(size: Size | undefined) {
  return size === 'fit' || (typeof size === 'object' && size.basis === 'fit')
}
// The starting width before surplus is shared. A percentage needs the space it
// refers to, so it counts as zero while a pane is adding up its own columns.
export function basis(size: Size | undefined, extent: number, fit = 0): number {
  if (typeof size === 'number') return size
  if (typeof size === 'string') return size === 'fit' ? fit : (extent * parseFloat(size)) / 100
  const { min = 0, max = Infinity } = size ?? {}
  return Math.max(min, Math.min(max, basis(size?.basis ?? 0, extent, fit)))
}

export function distribute(sizes: (Size | undefined)[], extent: number, fits: (number | undefined)[] = []) {
  const widths = sizes.map((s, i) => basis(s, extent, fits[i]))
  // An explicit basis keeps its size unless the caller also asks for growth.
  const weights = sizes.map((s) =>
    s === undefined ? 1 : typeof s === 'object' ? (s.grow ?? (s.basis === undefined ? 1 : 0)) : 0,
  )
  let remaining = extent - widths.reduce((a, b) => a + b, 0)
  while (remaining > 0.001) {
    const weight = weights.reduce((a, b) => a + b, 0)
    if (!weight) break
    const share = remaining / weight
    sizes.forEach((s, i) => {
      if (!weights[i]) return
      const max = typeof s === 'object' ? (s.max ?? Infinity) : Infinity
      const add = Math.min(share * weights[i], Math.max(0, max - widths[i]))
      widths[i] += add
      remaining -= add
      if (widths[i] >= max) weights[i] = 0
    })
  }
  return widths
}

// Coordinates are logical pixels measured from the start of the full track.
export class Axis {
  private edges: number[]
  // The room it takes before it grows. Rows that the browser stretched can shrink.
  readonly need: number
  constructor(sizes: number[], need?: number) {
    this.edges = [0]
    for (const n of sizes) {
      if (!(n > 0 && Number.isFinite(n))) throw Error('Expected positive track sizes')
      this.edges.push(this.total + n)
    }
    this.need = need ?? this.total
  }
  get count() {
    return this.edges.length - 1
  }
  get total() {
    return this.edges[this.count]
  }
  edge(index: number) {
    const i = Math.max(0, Math.min(index, this.count))
    const j = Math.floor(i)
    return j === i ? this.edges[j] : this.edges[j] + (i - j) * (this.edges[j + 1] - this.edges[j])
  }
  index(px: number) {
    let lo = 0,
      hi = this.count
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.edges[mid + 1] <= px) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  window(offset: number, size: number, overscan: number): Range {
    const end = offset + size + overscan
    const last = this.index(end)
    return {
      start: this.index(offset - overscan),
      end: last + Number(this.edge(last) < end && last < this.count),
    }
  }
  same(other: Axis) {
    return this.count === other.count && Math.abs(this.need - other.need) < 0.01 && this.edges.every((n, i) => Math.abs(n - other.edges[i]) < 0.01)
  }
  reveal(i: number, scroll: number, size: number) {
    return Math.min(this.edge(i), Math.max(scroll, this.edge(i + 1) - size))
  }
}

export function indices(range: Range, extra = -1) {
  const list = Array.from({ length: range.end - range.start }, (_, i) => range.start + i)
  if (extra >= 0 && extra < range.start) list.unshift(extra)
  if (extra >= range.end) list.push(extra)
  return list
}

export function runs<T>(rows: readonly T[], merge: (row: T, index: number) => unknown) {
  const start: number[] = [],
    span: number[] = []
  let last: unknown
  rows.forEach((row, i) => {
    const key = merge(row, i)
    const first = i && key !== undefined && key === last ? start[i - 1] : i
    start.push(first)
    span[first] = i - first + 1
    last = key
  })
  return { start, span }
}

// Keep logical coordinates independent of the smaller area being painted.
export class Slice {
  readonly origin: number
  readonly size: number
  constructor(
    private axis: Axis,
    readonly range: Range,
  ) {
    this.origin = axis.edge(range.start)
    this.size = axis.edge(range.end) - this.origin
  }
  edge(index: number) {
    return this.axis.edge(index) - this.origin
  }
  intersect(a: number, b: number) {
    const start = Math.max(a, this.range.start)
    const end = Math.min(b, this.range.end)
    if (end <= start) return null
    return { start: this.edge(start), end: this.edge(end), clippedStart: a < start, clippedEnd: b > end }
  }
}

// The inner margin absorbs a few frames of latency. Keep the old range
// between crossings, so small scroll offsets don't invalidate either host.
export class WindowBuffer {
  private range?: Range
  private low = 0
  private high = 0
  private axis?: Axis
  private extent = 0
  contains(offset: number) {
    return offset >= this.low && offset <= this.high
  }
  read(axis: Axis, offset: number, extent: number, virtual: boolean) {
    if (!virtual) {
      this.axis = undefined
      this.low = 0
      this.high = Infinity
      return { start: 0, end: axis.count }
    }
    if (this.range && this.axis === axis && extent === this.extent && this.contains(offset)) return this.range
    const margin = Math.min(400, Math.max(160, extent * 0.55))
    const range = axis.window(Math.max(0, Math.min(offset, axis.total - extent)), extent, margin)
    this.low = range.start ? axis.edge(range.start) + margin * 0.45 : 0
    this.high = range.end < axis.count ? axis.edge(range.end) - extent - margin * 0.45 : Infinity
    this.axis = axis
    this.extent = extent
    return (this.range = range)
  }
}
