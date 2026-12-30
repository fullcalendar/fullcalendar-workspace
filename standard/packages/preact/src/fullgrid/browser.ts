/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { WindowBuffer, type Axis } from './core'
import type { Align } from './keeper'
import type { LaneItem } from './measure'

// Who moved it: the browser (mostly someone scrolling), a call, or the grid
// itself because its content or viewport changed size.
export type Source = 'native' | 'api' | 'layout'
// Without `scrollend` support, and for how long to wait for a lost one.
const quiet = 150
const lost = 1000

// Share the accepted native offset. A delayed echo must never undo newer input.
//
// A browser can drop or replay a write while someone scrolls. So a correction
// during that time moves the content instead, by `shift`, and the native offset
// catches up at rest. Everything outside this class sees logical positions.
export class Channel {
  private ports = new Map<HTMLElement, number>()
  readonly buffer = new WindowBuffer()
  position = 0
  limit = 0
  // Counts deliberate moves, so a kept place knows that it's outdated.
  version = 0
  // Told about every accepted move.
  moved?: (position: number, source: Source) => void
  // Told once after a deliberate move, when nothing moves anymore.
  rested?: (position: number, source: Source) => void
  private shift = 0
  private busy = false
  private touched = false
  private fingers = 0
  private timer?: ReturnType<typeof setTimeout>
  // A call that came during a fling. The rest of the fling can't undo it.
  private pinned = false
  // When a wheel last turned.
  private turned = -quiet
  constructor(
    private property: 'scrollLeft' | 'scrollTop',
    private sign: number,
    private change: () => void,
    // Draws the content this much earlier. An axis without it is corrected at once.
    private offset?: (shift: number) => void,
  ) {}
  // Nobody is moving it, or it's back at the start with nothing above.
  get still() {
    return !this.busy || this.position <= 0
  }
  // Every element that shows this position.
  get elements() {
    return [...this.ports.keys()]
  }
  // Take both offsets in one listener. A framework can flush a horizontal
  // update between separate scroll listeners and discard pending vertical input.
  connect(port: HTMLElement, other?: Channel) {
    const channels = other ? [this, other] : [this]
    for (const c of channels) {
      const raw = c.sign * (c.position - c.shift)
      if (Math.abs(port[c.property] - raw) > 0.5) port[c.property] = raw
      c.ports.set(port, port[c.property])
      c.offset?.(c.shift)
    }
    const read = () => {
      for (const c of channels) {
        const raw = port[c.property]
        if (raw !== c.ports.get(port)) c.input(raw, port)
      }
    }
    // A removed row still gets the end of a touch that started on it.
    const touch = (e: TouchEvent) => {
      const { target } = e
      const lift = (e: Event) => {
        const { touches } = e as TouchEvent
        for (const c of channels) {
          c.fingers = touches.length
          if (!c.fingers) c.wait()
        }
        if (touches.length) return
        for (const name of ['touchend', 'touchcancel']) target!.removeEventListener(name, lift)
      }
      for (const c of channels) {
        c.fingers = e.touches.length
        c.touched = true
        c.pinned = false
      }
      for (const name of ['touchend', 'touchcancel']) target!.addEventListener(name, lift)
    }
    const wheel = () => {
      for (const c of channels) {
        c.touched = c.pinned = false
        c.turned = performance.now()
      }
    }
    // Every step of a wheel can end on its own, right before the next one. A stopped
    // fling can still send some last steps.
    const end = () => {
      for (const c of channels) c.pinned || performance.now() - c.turned < quiet ? c.wait(quiet) : c.rest()
    }
    const passive = { passive: true }
    port.addEventListener('scroll', read, passive)
    port.addEventListener('scrollend', end, passive)
    port.addEventListener('touchstart', touch, passive)
    port.addEventListener('wheel', wheel, passive)
    return () => {
      port.removeEventListener('scroll', read)
      port.removeEventListener('scrollend', end)
      port.removeEventListener('touchstart', touch)
      port.removeEventListener('wheel', wheel)
      for (const c of channels) {
        c.ports.delete(port)
        // Nothing may be left to report the end of a gesture.
        if (!c.ports.size && c.busy) c.wait(quiet)
      }
    }
  }
  // Take input the browser applied before its scroll event. Call this before
  // another element takes over the scrolling.
  flush() {
    for (const [el, known] of this.ports) {
      const raw = el[this.property]
      if (raw !== known) return this.input(raw, el)
    }
  }
  private input(raw: number, source: HTMLElement) {
    this.wait()
    if (this.pinned) return this.place(this.position, 'layout')
    this.busy = true
    this.version++
    const next = raw * this.sign + this.shift
    // It reached the empty space that shrinking rows left behind.
    const empty = next < 0 && this.shift < 0
    if (empty) this.slide(0)
    this.place(next, 'native', empty ? undefined : source)
    if (empty) this.write()
  }
  // The end of a gesture, when the browser says so or stays quiet.
  private wait(time = 'onscrollend' in window ? lost : quiet) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.rest(), time)
  }
  private rest() {
    if (this.fingers) return
    this.touched = false
    if (!this.busy) return
    clearTimeout(this.timer)
    const by = this.pinned ? 'api' : 'native'
    this.busy = this.pinned = false
    if (this.shift) {
      this.slide(0)
      this.write()
    }
    this.rested?.(this.position, by)
  }
  private slide(shift: number) {
    if (shift === this.shift) return
    this.shift = shift
    this.offset?.(shift)
  }
  // The content or the viewport changed. `position` keeps the same thing in view.
  resize(limit: number, position = this.position) {
    this.limit = Math.max(0, Math.round(limit))
    // Move the content before anything reads an offset, which could clamp it.
    const next = Math.max(0, Math.min(this.limit, position))
    if (this.busy && this.offset) this.slide(this.shift + next - this.position)
    this.place(next, 'layout')
  }
  // Go somewhere. This ends a gesture, and whatever it still had to correct.
  move(next: number) {
    const { busy } = this
    const flung = busy && this.touched && !this.fingers
    const { shift } = this
    this.slide(0)
    this.version++
    this.busy = this.pinned = flung
    if (flung) {
      this.wait()
      // Only an element that can't scroll loses the momentum of a touch, and only
      // once that has been painted.
      const ports = [...this.ports.keys()]
      const halt = (on: boolean) => ports.forEach((el) => el.toggleAttribute('data-fg-halt', on))
      halt(true)
      requestAnimationFrame(() => requestAnimationFrame(() => halt(false)))
    }
    const old = this.position
    this.place(next, 'api')
    // Both could already be at the start, while the browser isn't.
    if (shift) this.write()
    if (flung) return
    // Nothing moved, so a gesture still ends as one.
    if (old === this.position) return void (this.busy = busy)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.rested?.(this.position, 'api'))
  }
  private write(source?: HTMLElement) {
    const raw = (this.position - this.shift) * this.sign
    for (const el of this.ports.keys()) {
      if (el !== source && Math.abs(el[this.property] - raw) > 0.5) el[this.property] = raw
      this.ports.set(el, el[this.property])
    }
  }
  private place(next: number, by: Source, source?: HTMLElement) {
    const old = this.position
    this.position = Math.max(0, Math.min(this.limit, next))
    // Reading an offset flushes layout. A new grid is already at its start.
    if (!source && !old && !this.position) return
    this.write(source)
    if (old === this.position) return
    if (!this.buffer.contains(this.position)) this.change()
    this.moved?.(this.position, by)
  }
}

// Rows without a height of their own scroll with the page, or with any other
// ancestor. This only reads where they are, so it can't fight with that scrolling.
export class Page {
  readonly buffer = new WindowBuffer()
  position = 0
  // A server doesn't know it. Hydration starts the same way.
  extent = 0
  constructor(private change: () => void) {}
  connect(node: HTMLElement) {
    const read = () => {
      const { extent } = this
      const { top, height } = node.getBoundingClientRect()
      // A page can draw the grid at another size than it's laid out.
      const scale = height / node.offsetHeight || 1
      this.position = Math.max(0, -top / scale)
      this.extent = innerHeight / scale
      if (extent !== this.extent || !this.buffer.contains(this.position)) this.change()
    }
    const scroll = (e: Event) => {
      if ((e.target as Node).contains(node)) read()
    }
    const options = { capture: true, passive: true }
    addEventListener('scroll', scroll, options)
    addEventListener('resize', read)
    // Something above the grid can grow or go away.
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(read)
    observer?.observe(document.body)
    read()
    return () => {
      removeEventListener('scroll', scroll, options)
      removeEventListener('resize', read)
      observer?.disconnect()
    }
  }
}

// Scroll the page, or whatever else is around the grid, until a part of a section
// is in view. The part doesn't need to be in the document.
export function revealInPage(registry: Registry, node: HTMLElement, from: number, to: number) {
  const part = node.ownerDocument.createElement('div')
  part.style.cssText = `position:absolute;left:0;width:100%;top:${from}px;height:${to - from}px;visibility:hidden`
  // A header that sticks to the page covers what is behind it.
  const heads = registry.ordered.filter((s) => s.header).map((s) => s.node.getBoundingClientRect())
  if (heads.length && heads[heads.length - 1].bottom > node.getBoundingClientRect().top + 1)
    part.style.scrollMarginTop = heads.reduce((sum, box) => sum + box.height, 0) + 'px'
  part.style.scrollMarginBottom = (node.closest('.fg')!.querySelector<HTMLElement>('.fg-sticky-rails')?.offsetHeight ?? 0) + 'px'
  node.append(part)
  part.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  part.remove()
}

export type Height = number | { grow?: number; min?: number; max?: number }
export type Section = {
  id: string
  // Everything the grid needs to settle this section without rendering it.
  height?: Height
  natural: () => Axis
  // Its heights are more than an estimate.
  known: () => boolean
  // Its rows are in the document, where `known` heights put them.
  placed: () => boolean
  // Whether this row draws its own label in a column, outside any merged group.
  owns: (key: string, column: any, pane: string) => boolean
  line: (pane: string, column: any) => number
  refresh: () => void
  channel: Channel
  node: HTMLElement
  // Rows the arrow keys can reach, and all that a screen reader counts.
  count: number
  total: number
  // Some rows are inside others.
  nested: boolean
  semantic: boolean
  // Rows can leave the document while they are scrolled away.
  virtual: boolean
  // Go to a row, and stay with it while sizes settle.
  aim: (key: string, align: Align, offset?: number) => boolean
  first: () => { row: string; offset: number } | undefined
  // The row at a distance from the top of the first one.
  at: (y: number) => { row: string; index: number } | undefined
  // The current heights of all rows.
  axis: () => Axis
  header: boolean
  reveal: (row: number, column: number) => { row: number; col: number }
  // What a lane said it has to stop at.
  items: (row: number, column: number) => LaneItems | undefined
  key: (row: number) => string
  find: (key: string) => number
}
export interface LaneItems {
  list: readonly LaneItem[]
  // Whether the pane already draws an item. Scrolls there otherwise.
  show: (item: LaneItem) => boolean
}

// Registration order is independent of document order, especially after a keyed move.
export class Registry {
  private items = new Map<string, Section>()
  private claims = new Map<string, { id: string; total: number }>()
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
    const next = JSON.stringify(this.ordered.map((s) => [s.id, s.count, s.total, s.nested, s.semantic, s.header, s.key(0)]))
    if (next !== this.signature) {
      this.signature = next
      this.changed()
    }
  }
  // Rendering visits sections in document order. Before anything is mounted,
  // such as on a server, that order numbers the rows.
  claim(id: string, total: number) {
    if (!this.items.size) this.claims.set(id, { id, total })
  }
  get nested() {
    return this.ordered.some((s) => s.nested)
  }
  // The row with the tab stop went away, which the signature can't tell.
  refresh = () => this.changed()
  // Undefined until every section has mounted.
  get total() {
    return this.items.size ? this.offset('') : undefined
  }
  offset(id: string) {
    let n = 0
    for (const section of this.items.size ? this.ordered : this.claims.values()) {
      if (section.id === id) break
      n += section.total
    }
    return n
  }
}
