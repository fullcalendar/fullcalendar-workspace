/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import { distribute, isFit, type Axis } from './core'
import { Registry, type Channel, type Section } from './browser'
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
} from './model'

export interface Place {
  // A pane scrolls sideways, a section up and down.
  pane?: string
  section?: string
}
export interface GridHandle {
  root: HTMLElement
  position: (place: Place) => number
  // A pane moves to `x` and a section to `y`, both from the logical start.
  scrollTo: (to: Place & { x?: number; y?: number }) => void
  onScroll: (listener: (event: ScrollEvent) => void) => () => void
}
export interface ScrollEvent extends Place {
  position: number
  // The grid moved because its content or viewport changed size. Nobody scrolled.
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
  private bars?: { gutter: number; horizontal: number }
  private listeners = new Set<(event: ScrollEvent) => void>()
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
    return {
      root,
      position: (place) => find(place)?.position ?? 0,
      scrollTo: ({ pane, section, x, y }) => {
        if (x !== undefined) find({ pane })?.move(x)
        if (y !== undefined) find({ section: section ?? '' })?.move(y)
      },
      onScroll: (listener) => {
        this.listeners.add(listener)
        return () => void this.listeners.delete(listener)
      },
    }
  }
  private emit(event: ScrollEvent) {
    for (const listener of this.listeners) listener(event)
  }
  configure(panes: readonly PaneSpec<ColumnSpec<any>>[], channels: Channel[], fill: boolean, sticky: boolean) {
    if (panes === this.panes && channels === this.channels && fill === this.fill && sticky === this.sticky) return
    Object.assign(this, { panes, channels, fill, sticky })
    channels.forEach((c, i) => (c.moved = (position, resized) => this.emit({ pane: panes[i]?.id, position, resized })))
    this.meter.request()
  }
  add(section: Section) {
    section.channel.moved = (position, resized) => this.emit({ section: section.id, position, resized })
    return this.registry.add(section)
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
    const lastId = last?.matches('.fg-body:not(.fg-flow)') ? last.getAttribute('data-section') : undefined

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
        const natural = axes.get(s.id)!.total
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
          meter.group((el as HTMLElement).dataset.section!, 'flow').get('')?.height ||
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
            if (s.owns(key, column)) label = Math.max(label, box.width)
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
  const taken = sections.filter((s) => typeof s.height !== 'object').map((s) => (s.height as number) ?? axes.get(s.id)!.total)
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
