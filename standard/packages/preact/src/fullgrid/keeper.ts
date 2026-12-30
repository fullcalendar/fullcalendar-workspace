/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import type { Axis } from './core'
import type { Channel } from './browser'

export type Align = 'start' | 'center' | 'end' | 'nearest'
type Keys = { list: string[]; byKey: Map<string, number> }
// A row with its distance below the start of the viewport, or a row someone asked for.
type Mark = { key: string; offset: number } | { key: string; align: Exclude<Align, 'nearest'>; offset?: number }
export type Spot = { position: number; mark?: Mark; pending?: number }

export function aligned(axis: Axis, i: number, align: Align, extent: number, position: number, offset = 0) {
  const [start, end] = [axis.edge(i), axis.edge(i + 1)]
  if (align === 'nearest') return axis.reveal(i, position, extent)
  return align === 'start' ? start - offset : align === 'end' ? end - extent : (start + end - extent) / 2
}

// Keep the same row in view while rows change size, appear, move or leave. The
// place belongs to a key, and lasts until someone moves the section.
export class Keeper {
  private settled?: { y: Axis; keys: Keys; extent: number; position: number }
  private mark?: Mark
  private version = -1
  // Columns only stay where someone asked for one.
  constructor(
    private channel: Channel,
    private asked = false,
  ) {}

  // Where the section belongs with these rows. Hosts can ask while they render.
  // `resolve` finds the row that shows instead of a hidden one.
  spot(y: Axis, keys: Keys, extent: number, resolve: (key: string) => string | undefined, pending = false): Spot {
    const { channel, settled: old } = this
    const kept = this.version === channel.version ? this.mark : undefined
    // A row in the middle or at the end moves with the size of the viewport too.
    const steady = old?.extent === extent || !kept || !('align' in kept)
    if (!old || (old.y === y && old.keys === keys && steady)) return { position: channel.position, mark: kept }
    const position = kept ? old.position : channel.position
    if (!kept && this.asked) return { position }
    // New rows can appear above the first one while nobody has scrolled away from it.
    if (!kept && position <= 0) return { position: 0 }
    const mark = kept ?? pick(old.y, old.keys, position, extent)
    const at = keys.byKey.get(mark.key)
    if (at !== undefined) return { position: locate(y, at, mark, extent), mark }
    if (this.asked) return { position: channel.position }
    const next = successor(old, keys, mark.key, position, resolve)
    if (next) return { position: locate(y, keys.byKey.get(next.key)!, next, extent), mark: next }
    return pending ? { position: channel.position, mark, pending: position } : { position: 0 }
  }
  // The rows are in the document now.
  settle(y: Axis, keys: Keys, extent: number, known: boolean, { position, mark, pending }: Spot) {
    if (pending === undefined) this.settled = known ? { y, keys, extent, position } : undefined
    else this.settled!.position = pending
    this.mark = mark
    this.version = this.channel.version
  }
  // Knows where the rows are, so it can go to one.
  get placed() {
    return !!this.settled
  }
  aim(key: string, align: Align, extent: number, offset?: number) {
    const { settled: old, channel } = this
    const i = old?.keys.byKey.get(key)
    if (!old || i === undefined) return false
    const position = aligned(old.y, i, align, extent, channel.position, offset)
    // Where a nearest place ends up decides which side stays put later.
    const side = align !== 'nearest' ? align : position < channel.position ? 'start' : position > channel.position ? 'end' : undefined
    channel.move(position)
    if (!side) return true
    this.mark = { key, align: side, offset }
    this.version = channel.version
    old.position = position
    return true
  }
  // What a page can remember and ask for again.
  first(extent: number) {
    const { settled: old, channel } = this
    if (!old?.keys.list.length) return
    const { key, offset = 0 } = pick(old.y, old.keys, channel.position, extent, false)
    return { row: key, offset }
  }
}

function locate(y: Axis, i: number, mark: Mark, extent: number) {
  if ('align' in mark) return aligned(y, i, mark.align, extent, 0, mark.offset)
  // A row that shrank under the edge still shows its last pixel.
  const { offset } = mark
  return y.edge(i) + (offset < 0 ? Math.min(-offset, Math.max(0, y.edge(i + 1) - y.edge(i) - 1)) : -offset)
}
// The row at the top of the viewport stays. When it's mostly gone, the next one
// says more about where someone is.
function pick(y: Axis, { list }: Keys, position: number, extent: number, half = true): { key: string; offset: number } {
  let i = Math.min(y.index(position), y.count - 1)
  const [start, end] = [y.edge(i), y.edge(i + 1)]
  if (half && position - start >= (end - start) / 2 && end - position < extent / 2 && i + 1 < y.count) i++
  return { key: list[i], offset: y.edge(i) - position }
}
// The row is gone. Hold the one that contains it, or else its closest neighbor.
function successor(
  { y, keys: { list, byKey } }: { y: Axis; keys: Keys },
  keys: Keys,
  gone: string,
  position: number,
  resolve: (key: string) => string | undefined,
): { key: string; offset: number } | undefined {
  const i = byKey.get(gone)
  if (i === undefined) return
  const offset = (j: number) => y.edge(j) - position
  const parent = resolve(gone)
  if (parent !== undefined && keys.byKey.has(parent)) return { key: parent, offset: Math.max(0, offset(byKey.get(parent) ?? i)) }
  for (let d = 1; d < list.length; d++)
    for (const j of [i + d, i - d]) if (keys.byKey.has(list[j])) return { key: list[j], offset: offset(j) }
}
