/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { WindowBuffer, type Axis } from './core'

// Share the accepted native offset. A delayed echo must never undo newer input.
export class Channel {
  private ports = new Map<HTMLElement, number>()
  readonly buffer = new WindowBuffer()
  position = 0
  limit = 0
  // Told about every accepted move, whoever made it. A new size can make one too.
  moved?: (position: number, resized: boolean) => void
  private resizing = false
  constructor(
    private property: 'scrollLeft' | 'scrollTop',
    private sign: number,
    private change: () => void,
  ) {}
  // Take both offsets in one listener. A framework can flush a horizontal
  // update between separate scroll listeners and discard pending vertical input.
  connect(port: HTMLElement, other?: Channel) {
    const channels = other ? [this, other] : [this]
    for (const c of channels) {
      port[c.property] = c.sign * c.position
      c.ports.set(port, port[c.property])
    }
    const read = () => {
      for (const c of channels) {
        const raw = port[c.property]
        if (raw !== c.ports.get(port)) c.move(raw * c.sign, port)
      }
    }
    port.addEventListener('scroll', read, { passive: true })
    return () => {
      port.removeEventListener('scroll', read)
      for (const c of channels) c.ports.delete(port)
    }
  }
  // Take input the browser applied before its scroll event. Call this before
  // another element takes over the scrolling.
  flush() {
    for (const [el, known] of this.ports) {
      const raw = el[this.property]
      if (raw !== known) return this.move(raw * this.sign, el)
    }
  }
  resize(limit: number, position = this.position) {
    this.limit = Math.max(0, Math.round(limit))
    this.resizing = true
    this.move(position)
    this.resizing = false
  }
  move(next: number, source?: HTMLElement) {
    const old = this.position
    this.position = Math.max(0, Math.min(this.limit, next))
    // Reading an offset flushes layout. A new grid is already at its start.
    if (!source && !old && !this.position) return
    for (const el of this.ports.keys()) {
      const raw = this.position * this.sign
      if (el !== source && Math.abs(el[this.property] - raw) > 0.5) el[this.property] = raw
      this.ports.set(el, el[this.property])
    }
    if (old === this.position) return
    if (!this.buffer.contains(this.position)) this.change()
    this.moved?.(this.position, this.resizing)
  }
}

export type Height = number | { grow?: number; min?: number; max?: number }
export type Section = {
  id: string
  // Everything the grid needs to settle this section without rendering it.
  height?: Height
  natural: () => Axis
  // Its heights are more than an estimate.
  known: () => boolean
  // Whether this row draws its own label in a column, outside any merged group.
  owns: (key: string, column: any) => boolean
  line: (pane: string, column: any) => number
  refresh: () => void
  channel: Channel
  node: HTMLElement
  count: number
  header: boolean
  reveal: (row: number, column: number) => number
  key: (row: number) => string
  find: (key: string) => number
}

// Registration order is independent of document order, especially after a keyed move.
export class Registry {
  private items = new Map<string, Section>()
  private claims = new Map<string, { id: string; count: number }>()
  private signature = ''
  ordered: Section[] = []
  constructor(private changed: () => void) {}
  add(section: Section) {
    if (this.items.has(section.id)) throw Error('Duplicate section ' + section.id)
    this.items.set(section.id, section)
    this.claims.clear()
    this.sync()
    return () => {
      this.items.delete(section.id)
      this.sync()
    }
  }
  sync = () => {
    this.ordered = [...this.items.values()].sort((a, b) =>
      a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    const next = JSON.stringify(this.ordered.map((s) => [s.id, s.count, s.header, s.key(0)]))
    if (next !== this.signature) {
      this.signature = next
      this.changed()
    }
  }
  // Rendering visits sections in document order. Before anything is mounted,
  // such as on a server, that order numbers the rows.
  claim(id: string, count: number) {
    if (!this.items.size) this.claims.set(id, { id, count })
  }
  // Undefined until every section has mounted.
  get total() {
    return this.items.size ? this.offset('') : undefined
  }
  offset(id: string) {
    let n = 0
    for (const section of this.items.size ? this.ordered : this.claims.values()) {
      if (section.id === id) break
      n += section.count
    }
    return n
  }
}

export function scrollIntoView(axis: Axis, index: number, channel: Channel, extent: number) {
  channel.move(axis.reveal(index, channel.position, extent))
}
