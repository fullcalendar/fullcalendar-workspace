/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { distribute, isFit, type Axis } from './core'
import { Registry, type Channel, type Section, type Source } from './browser'
import { Keeper, type Align } from './keeper'
import { flushSizes } from '../layout/resize-observer'
import { Meter, cellGroup } from './measure'
import {
  buildLayout,
  edge,
  exceeds,
  fitKey,
  limitOf,
  scrollControls,
  unmeasured,
  type ColumnSpec,
  type Geometry,
  type PaneSpec,
  type Track,
} from './model'

export interface Place {
  // A pane scrolls sideways, a section up and down.
  pane?: string
  section?: string
}
export interface GridHandle {
  root: HTMLElement
  position: (place: Place) => number
  // A pane moves to `x` and a section to `y`, both from the logical start. Or name
  // a column or row, and it stays there while sizes settle, until something else
  // moves. False if there is no such place.
  scrollTo: (to: Place & Target) => boolean
  // The row at a distance from the top of a section's first row, such as under a pointer.
  rowAt: (place: Place, y: number) => { row: string; index: number } | undefined
  // The elements that scroll now, for code that has to scroll them near an edge.
  scrollports: () => HTMLElement[]
  // The row at the top of a section, to go back to with `scrollTo`.
  firstRow: (place: Place) => { row: string; offset: number } | undefined
  // Where the rows of a section or the columns of a pane are now, such as for a
  // pointer's distance to the start of a canvas.
  axis: (place: Place) => Axis | undefined
  onScroll: (listener: (event: ScrollEvent) => void) => () => void
  // Once, after someone scrolled or a call moved it, but not for the grid's own changes.
  onScrollEnd: (listener: (event: ScrollEvent) => void) => () => void
}
export interface Target {
  x?: number
  y?: number
  row?: string | number
  column?: string
  align?: Align
  // How far a row or column that goes to the start stays from it.
  offset?: number
}
export interface ScrollEvent extends Place {
  position: number
  // Native movement doesn't have to be a person's. The browser also follows the
  // focus. With `layout`, content or viewport changed size and nobody scrolled.
  source: Source
  resized: boolean
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const parts = '.fg-rails, .fg-ruler, .fg-gauge'

// Collect, read once, solve in memory, publish once. A pass that ends in the
// same geometry publishes nothing.
export class Controller {
  readonly meter = new Meter(() => flushSizes(() => this.settle()))
  readonly registry: Registry
  // The host's latest props.
  panes: readonly PaneSpec<ColumnSpec<any>>[] = []
  channels: Channel[] = []
  // The grid has an assigned height for its bodies to share.
  fill = false
  sticky = false
  private geometry = unmeasured
  private paper = false
  // Paper has its own geometry, so the screen comes back the way it was.
  private screen = unmeasured
  private solved = new Map<string, { axis: Axis; height: string }>()
  private widths = new Map<string, Axis>()
  private ruler?: HTMLElement
  private gauge?: HTMLElement
  private waiting?: () => void
  // Where the rows were before they went on paper. Those are other elements.
  private left = new Map<string, { row: string; offset: number }>()
  private bars?: { gutter: number; horizontal: number }
  private listeners = { move: new Set<(event: ScrollEvent) => void>(), rest: new Set<(event: ScrollEvent) => void>() }
  private columns = new Map<Channel, { keeper: Keeper; track: Track<any>; keys: { list: string[]; byKey: Map<string, number> } }>()
  constructor(
    private publish: (geometry: Geometry, paper: boolean) => void,
    redraw: () => void,
  ) {
    this.registry = new Registry(() => {
      redraw()
      this.meter.request()
    })
  }

  layout<P extends PaneSpec<ColumnSpec<any>>>(panes: readonly P[], channels: Channel[], geometry: Geometry) {
    return buildLayout(panes, channels, geometry, this.widths)
  }
  handle(root: HTMLElement): GridHandle {
    const find = ({ pane, section }: Place) =>
      section === undefined
        ? this.channels[this.panes.findIndex((p) => p.id === pane)]
        : this.registry.ordered.find((s) => s.id === section)?.channel
    const sectionOf = (id: string | undefined) => this.registry.ordered.find((s) => s.id === id)
    const subscribe = (kind: 'move' | 'rest') => (listener: (event: ScrollEvent) => void) => {
      this.listeners[kind].add(listener)
      return () => void this.listeners[kind].delete(listener)
    }
    return {
      root,
      position: (place) => find(place)?.position ?? 0,
      scrollTo: ({ pane, section, x, y, row, column, align = 'start', offset }) => {
        const [across, down] = [pane === undefined ? undefined : find({ pane }), sectionOf(section)]
        let found = (across || down) !== undefined
        if (x !== undefined) across?.move(x)
        if (y !== undefined) down?.channel.move(y)
        if (column !== undefined) {
          const { keeper, track } = (across && this.columns.get(across)) ?? {}
          found = !!keeper?.aim(column, align, track!.width - track!.filler, offset)
        }
        if (row !== undefined) found = !!down?.aim(String(row), align, offset) && found
        return found
      },
      firstRow: ({ section }) => sectionOf(section)?.first(),
      rowAt: ({ section }, y) => sectionOf(section)?.at(y),
      scrollports: () => [...new Set([...this.channels, ...this.registry.ordered.map((s) => s.channel)].filter((c) => c.limit > 0).flatMap((c) => c.elements))],
      axis: ({ pane, section }) => {
        const channel = section === undefined && find({ pane })
        return channel ? this.columns.get(channel)?.track.x : sectionOf(section)?.axis()
      },
      onScroll: subscribe('move'),
      onScrollEnd: subscribe('rest'),
    }
  }
  // Sections can commit after the grid, and measure once more after print. Wait
  // until each of them knows its rows and limits.
  whenReady(root: HTMLElement, tell: (grid: GridHandle | null) => void) {
    let told = false
    const wait = () => {
      const { ordered } = this.registry
      if (this.waiting !== wait || !this.geometry.ready || !ordered.length || !ordered.every((s) => s.placed())) return
      this.waiting = undefined
      told = true
      tell(this.handle(root))
    }
    this.waiting = wait
    this.arrive()
    return () => {
      if (this.waiting === wait) this.waiting = undefined
      if (told) tell(null)
    }
  }
  // A section placed its rows. Others can follow in the same commit.
  arrive() {
    if (this.waiting || this.left.size)
      queueMicrotask(() => {
        // Anything the consumer asks for once it's ready comes after this.
        if (!this.paper) for (const s of this.registry.ordered) this.comeBack(s)
        this.waiting?.()
      })
  }
  private comeBack(section: Section) {
    const { left } = this
    const at = left.get(section.id)
    if (!at || !section.placed()) return
    left.delete(section.id)
    section.aim(at.row, 'start', at.offset)
  }
  private listen(channel: Channel, place: Place) {
    const tell = (kind: 'move' | 'rest') => (position: number, source: Source) => {
      // Rows that nobody has seen yet can get a better estimate now.
      if (kind === 'rest' && place.section !== undefined) this.meter.request()
      for (const listener of this.listeners[kind]) listener({ ...place, position, source, resized: source === 'layout' })
    }
    channel.moved = tell('move')
    channel.rested = tell('rest')
  }
  // The panes have new columns or room. Keep the ones someone asked for.
  slide(tracks: readonly Omit<Track<PaneSpec<ColumnSpec<any>>>, 'range'>[]) {
    for (const channel of this.columns.keys()) if (!tracks.some((t) => t.channel === channel)) this.columns.delete(channel)
    for (const track of tracks) {
      const { channel, x, width, filler, pane } = track
      const old = this.columns.get(channel)
      const list = pane.columns.map((c) => c.id)
      const keys = old && old.keys.list.join('\0') === list.join('\0') ? old.keys : { list, byKey: new Map(list.map((k, i) => [k, i])) }
      const keeper = old?.keeper ?? new Keeper(channel, true)
      const spot = keeper.spot(x, keys, width - filler, (key) => key)
      channel.resize(x.total + filler - width, spot.position)
      keeper.settle(x, keys, width - filler, true, spot)
      this.columns.set(channel, { keeper, track: track as Track<any>, keys })
    }
  }
  configure(panes: readonly PaneSpec<ColumnSpec<any>>[], channels: Channel[], fill: boolean, sticky: boolean) {
    if (panes === this.panes && channels === this.channels && fill === this.fill && sticky === this.sticky) return
    Object.assign(this, { panes, channels, fill, sticky })
    channels.forEach((c, i) => this.listen(c, { pane: panes[i]?.id }))
    this.meter.request()
  }
  add(section: Section) {
    const { id } = section
    this.listen(section.channel, { section: id })
    const remove = this.registry.add(section)
    return () => {
      const at = section.channel.position > 0 && section.first()
      if (at) {
        this.left.set(id, at)
        // By then it's known whether it left for paper.
        queueMicrotask(() => this.paper || this.left.delete(id))
      }
      remove()
    }
  }
  // A section reports its own changes. Results of the last solve are no news.
  check(section: Section) {
    const last = this.solved.get(section.id)
    if (last?.axis !== section.natural() || last.height !== JSON.stringify(section.height)) this.meter.request()
  }

  // Print has no scrollports. Without a ruler only its themed dividers need a
  // measurement. A printed bare grid still fits its columns and rows.
  connect(root: HTMLElement, paper: boolean, ruler?: HTMLElement, gauge?: HTMLElement) {
    const { meter, registry } = this
    Object.assign(this, { ruler, gauge, paper, geometry: this.screen, bars: undefined })
    meter.root = root
    meter.request()
    if (!ruler) return () => void (meter.root = undefined)
    const stop = meter.watch(ruler, { scope: '', group: 'ruler', item: '', axis: this.fill ? 'both' : 'x' })
    const extras = new Map<Element, () => void>()
    let serial = 0
    // Anything between the sections takes height from the growing bodies.
    const watch = () => {
      const now = new Set(this.fill ? Array.from(root.children).filter((el) => !el.matches('.fg-section, ' + parts)) : [])
      for (const [el, off] of extras)
        if (!now.has(el)) {
          off()
          extras.delete(el)
        }
      for (const el of now)
        if (!extras.has(el))
          extras.set(el, meter.watch(el, { scope: '', group: 'chrome', item: String(serial++), axis: 'y', output: !!el.querySelector('.fg-section') }))
    }
    const observer = new MutationObserver((records) => {
      if (!records.some((r) => r.target === root || !(r.target as Element).closest('.fg-section'))) return
      registry.sync()
      watch()
      meter.request()
    })
    observer.observe(root, { childList: true, subtree: true })
    watch()
    return () => {
      observer.disconnect()
      for (const off of extras.values()) off()
      stop()
      meter.root = undefined
    }
  }

  settle() {
    const { meter, registry, panes, fill } = this
    const root = meter.root
    if (!root) return
    const changed = meter.read()
    const dividers = Object.fromEntries(
      panes.flatMap((p) => {
        const strips = [...meter.group('', 'divider' + p.id).values()]
        return strips.length ? [[p.id, Math.max(...strips.map((s) => s.width))]] : []
      }),
    )
    if (!this.ruler) return this.commit({ ...this.geometry, dividers })
    const box = meter.group('', 'ruler').get('')
    if (!box?.width) return
    if (!this.bars || changed.has('')) {
      const el = this.gauge!
      this.bars = { gutter: el.offsetWidth - el.clientWidth, horizontal: el.offsetHeight - el.clientHeight }
    }
    const sections = registry.ordered
    const available = fill ? box.height - this.chrome(root) : 0
    const end = root.lastElementChild
    // Sections can sit inside the consumer's own wrappers.
    let last = end?.classList.contains('fg-rails') ? end.previousElementSibling : end
    while (last?.lastElementChild && !last.matches('.fg-section')) last = last.lastElementChild
    const lastId = last?.matches('.fg-body:not(.fg-flow), .fg-body.fg-stack') ? last.getAttribute('data-section') : undefined

    // Arithmetic only from here.
    const axes = new Map(sections.map((s) => [s.id, s.natural()]))
    const next: Geometry = {
      ...this.bars,
      width: box.width,
      ready: this.geometry.ready || (sections.length > 0 && sections.every((s) => s.known())),
      bounded: false,
      native: false,
      lastBody: lastId ?? undefined,
      fits: this.fits(sections),
      dividers,
      heights: {},
      tops: this.paper ? Object.fromEntries(sections.map((s) => [s.id, meter.top(s.node)])) : {},
    }
    // A bar on one axis can cause one on the other. Costs only accumulate
    // within a solve, so this ends after each has been added once.
    for (let rail = 0, pass = 0; pass < 4; pass++) {
      if (fill) next.heights = share(sections, axes, available - rail, this.geometry.heights)
      const scrolls = (s: Section) => {
        const natural = axes.get(s.id)!.need
        return exceeds(limitOf(s.height, natural, fill, next.heights[s.id]), natural)
      }
      const before = next.bounded
      next.bounded ||= sections.some(scrolls)
      // It can own the page's scrollbar too, unless that has to stay in view.
      next.native = sections.some((s) => s.id === lastId && (scrolls(s) || !this.sticky))
      const { railHeight } = scrollControls(buildLayout(panes, this.channels, next).tracks, next)
      if (before === next.bounded && railHeight <= rail) break
      rail = Math.max(rail, railHeight)
    }
    const moved = sections.filter((s) => this.solved.get(s.id)?.axis !== axes.get(s.id))
    this.solved = new Map(
      sections.map((s) => [s.id, { axis: axes.get(s.id)!, height: JSON.stringify(s.height) }]),
    )
    this.commit(next)
    for (const s of moved) s.refresh()
  }
  private commit(next: Geometry) {
    if (JSON.stringify(next) === JSON.stringify(this.geometry)) return
    this.geometry = next
    if (!this.paper) this.screen = next
    this.meter.rest()
    this.publish(next, this.paper)
  }

  // Everything in the column except section content. The content height was
  // assigned, so subtracting it keeps this independent of the last solution.
  private chrome(root: HTMLElement) {
    const { meter } = this
    let height = 0
    for (const child of Array.from(root.children)) {
      if (child.matches(parts)) continue
      const sections = child.matches('.fg-section') ? [child] : Array.from(child.querySelectorAll('.fg-section'))
      height += meter.height(child)
      for (const el of sections)
        height -=
          parseFloat((el as HTMLElement).style.height) ||
          (!(el as HTMLElement).style.flex && sum(Array.from(meter.group((el as HTMLElement).dataset.section!, 'flow').values(), (box) => box.height))) ||
          el.clientHeight
    }
    return height
  }

  // The widest label plus the thickest line any participating section draws.
  private fits(sections: Section[]) {
    const fits: Geometry['fits'] = {}
    for (const pane of this.panes)
      pane.columns.forEach((column, i) => {
        if (!isFit(column.width)) return
        const divided = edge(pane.columnBorderSide ?? 'start', i, i + 1, pane.columns.length)
        let label = 0
        let line = 0
        for (const s of sections) {
          for (const [key, box] of this.meter.group(s.id, cellGroup(pane.id, column.id)))
            if (s.owns(key, column, pane.id)) label = Math.max(label, box.width)
          if (divided) line = Math.max(line, s.line(pane.id, column))
        }
        // Engines store sizes in 1/64 pixel. Never round a label's own box down.
        if (label) fits[fitKey(pane.id, column.id)] = Math.ceil((label + line) * 64 - 0.02) / 64
      })
    return fits
  }
}

// Engines round an assigned height, so the space left for it moves by a fraction
// each time. Keep the last height unless it really changed.
function share(sections: Section[], axes: Map<string, Axis>, available: number, last: Geometry['heights']) {
  const growing = sections.filter((s) => typeof s.height === 'object')
  const taken = sections.filter((s) => typeof s.height !== 'object').map((s) => (s.height as number) ?? axes.get(s.id)!.need)
  const heights = distribute(
    growing.map(({ height }) => height as object),
    available - sum(taken),
  )
  return Object.fromEntries(
    growing.map(({ id }, i) => {
      const next = Math.max(1, heights[i])
      return [id, Math.abs(next - last[id]) < 0.05 ? last[id] : next]
    }),
  )
}
