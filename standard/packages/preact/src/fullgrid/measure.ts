/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import type { Reporter } from './model'
import { markSettleActivity, settleRequestAnimationFrame } from '../util/settle'
import { withSizes } from '../layout/resize-observer'

export type Box = { width: number; height: number }
export type Target = {
  // The section reading this value, or an empty string for the whole grid.
  scope: string
  group: string
  item: string
  // The natural dimension. The other one can be an output of the layout.
  axis: 'x' | 'y' | 'both'
  // Remember a row's contribution after it leaves the virtual window.
  keep?: boolean
  // The layout resizes this box too, such as a wrapper around sections.
  output?: boolean
}
type Entry = Box & { row?: unknown; mode?: boolean; live?: boolean }
type Scope = { revision: number; groups: Map<string, Map<string, Entry>> }

// One registry of natural boxes per grid. Registration never reads the DOM.
// Everything registered in one commit is read together before the next paint.
export class Meter {
  root?: HTMLElement
  private targets = new Map<Element, Target & { box?: Box }>()
  private dirty = new Set<Element>()
  private scopes = new Map<string, Scope>()
  private stale = new Set<string>()
  private observer?: ResizeObserver
  private pending = false
  private ratio = { x: 1, y: 1 }
  private queued = false
  private resting = false
  constructor(private tick: () => void) {}

  watch(el: Element, target: Target) {
    // A test environment can run effects without having the observer.
    if (typeof ResizeObserver !== 'undefined') this.observer ??= new ResizeObserver((entries) => this.deliver(entries))
    this.targets.set(el, { ...target })
    this.dirty.add(el)
    this.observer?.observe(el, { box: 'border-box' })
    this.request()
    return () => {
      this.observer?.unobserve(el)
      this.targets.delete(el)
      this.dirty.delete(el)
      if (target.keep || !this.scopes.get(target.scope)?.groups.get(target.group)?.delete(target.item)) return
      this.touch(target.scope)
      this.request()
    }
  }
  // A lane with absolute children has no natural box. Its renderer knows how
  // much room the stack needs. Hosts may report while rendering, before the old
  // data is pruned, so each report names the row and mode it belongs to.
  report(scope: string, group: string, item: string, height: number | undefined, row: unknown, mode: boolean) {
    const items = this.items(scope, group)
    const old = items.get(item)
    if (old && height !== undefined) Object.assign(old, { row, mode })
    if (old?.height === height) return
    if (height === undefined) items.delete(item)
    else items.set(item, { width: 0, height, row, mode })
    this.touch(scope)
    this.request()
  }
  // Content that watches its own size reports each dimension when it changes and
  // clears it when it leaves. Until then the value stays true.
  reportSize(scope: string, group: string, item: string, axis: 'width' | 'height', size: number | null | undefined, away = false) {
    const items = this.items(scope, group)
    const old = items.get(item)
    // It only scrolled away. Its last size is the best guess for its row.
    if (size == null && away) {
      if (old) old.live = false
      return
    }
    const next = { width: old?.width ?? 0, height: old?.height ?? 0, live: true, [axis]: size ?? 0 }
    if ((old?.[axis] ?? 0) === next[axis]) {
      if (old) old.live = true
      return
    }
    if (next.width || next.height) items.set(item, next)
    else items.delete(item)
    this.touch(scope)
    this.request()
  }
  // A new layout can come while the browser delivers sizes. It reports an error
  // if that resizes an observed ancestor, so stop watching those until later.
  rest() {
    const outputs = () => Array.from(this.targets.keys()).filter((el) => this.targets.get(el)!.output)
    for (const el of outputs()) this.observer?.unobserve(el)
    if (this.resting) return
    this.resting = true
    settleRequestAnimationFrame(() => {
      this.resting = false
      for (const el of outputs()) this.observer?.observe(el, { box: 'border-box' })
    })
  }
  request() {
    if (this.queued) return
    this.queued = true
    const run = () => {
      this.queued = false
      this.tick()
    }
    withSizes(run, !this.scopes.size)
  }
  // Only note what changed. Reads and writes wait for the next frame, so an
  // observer delivery never triggers another one.
  private deliver(entries: ResizeObserverEntry[]) {
    markSettleActivity()
    for (const entry of entries) {
      const target = this.targets.get(entry.target)
      const size = entry.borderBoxSize[0]
      // The given width decides the responsive mode, so its last fraction counts.
      const tolerance = target?.group === 'ruler' ? 0.01 : 0.05
      if (target && !same(target, { width: size.inlineSize, height: size.blockSize }, tolerance))
        this.dirty.add(entry.target)
    }
    if (!this.dirty.size || this.pending) return
    this.pending = true
    settleRequestAnimationFrame(() => {
      this.pending = false
      this.tick()
    })
  }
  // Read all pending boxes and return the scopes with a changed value.
  read() {
    const root = this.root
    const changed = this.stale
    this.stale = new Set()
    if (!root || !this.dirty.size) return changed
    const { width: outer, height: tall } = root.getBoundingClientRect()
    // A hidden grid has no usable sizes. Keep the last ones until it returns.
    if (!outer) return changed
    // Undo an ancestor's transform. Rounding alone is less than a pixel.
    const own = root.offsetWidth || outer // a test environment can lack it
    const x = Math.abs(outer - own) < 1 ? 1 : outer / own
    // The width is more exact, so it counts for both unless they really differ.
    const high = root.offsetHeight
    const ratio = (this.ratio = { x, y: !high || Math.abs(tall - high * x) < 1 ? x : tall / high })
    for (const el of this.dirty) {
      const target = this.targets.get(el)!
      const rect = el.getBoundingClientRect()
      const box = { width: rect.width / ratio.x, height: rect.height / ratio.y }
      const old = target.box
      if (old && same(target, box, 0.01)) continue
      target.box = box
      const items = this.items(target.scope, target.group)
      const last = items.get(target.item)
      items.set(target.item, box)
      if (last && same({ ...target, box: last }, box, 0.01)) continue
      this.touch(target.scope)
      changed.add(target.scope)
    }
    // Touching a scope above marked it again. It is part of this result.
    this.stale.clear()
    this.dirty.clear()
    return changed
  }
  // Content may have changed without a new element. Read it before painting.
  invalidate(scope?: string) {
    for (const [el, target] of this.targets) if (scope === undefined || target.scope === scope) this.dirty.add(el)
    if (this.dirty.size) this.request()
  }
  height(el: Element) {
    return el.getBoundingClientRect().height / this.ratio.y
  }
  // How far an element is below the top of the grid.
  top(el: Element) {
    return (el.getBoundingClientRect().top - this.root!.getBoundingClientRect().top) / this.ratio.y
  }
  group(scope: string, group: string): ReadonlyMap<string, Box> {
    return this.scopes.get(scope)?.groups.get(group) ?? empty
  }
  revision(scope: string) {
    return this.scopes.get(scope)?.revision ?? 0
  }
  // Forget rows that left the data, and what an unmounted row measured before
  // its data changed. Mounted ones are read again anyway.
  prune(scope: string, has: (item: string) => boolean, changed: (item: string) => boolean, row: (item: string) => unknown) {
    this.forget(scope, (item, box, mounted) => !has(item) || (!mounted && !box.live && changed(item) && box.row !== row(item)))
  }
  // Every responsive label may have changed. Read the mounted ones again and
  // drop the others, which belong to the old mode.
  changeMode(mode: boolean) {
    for (const scope of this.scopes.keys())
      this.forget(scope, (_, box, mounted) => !mounted && !box.live && box.mode !== mode)
    this.invalidate()
  }
  private forget(scope: string, drop: (item: string, box: Entry, mounted: boolean) => boolean) {
    const mounted = new Set<string>()
    for (const t of this.targets.values()) if (t.scope === scope) mounted.add(t.group + t.item)
    let removed = false
    for (const [name, items] of this.scopes.get(scope)?.groups ?? [])
      if (/^(cell|lane)/.test(name))
        for (const [item, box] of items)
          if (drop(item, box, mounted.has(name + item))) {
            items.delete(item)
            removed = true
          }
    if (!removed) return
    this.touch(scope)
    this.request()
  }
  drop(scope: string) {
    this.scopes.delete(scope)
  }
  private items(scope: string, group: string) {
    const { groups } = this.scope(scope)
    let items = groups.get(group)
    if (!items) groups.set(group, (items = new Map()))
    return items
  }
  private scope(id: string) {
    let scope = this.scopes.get(id)
    if (!scope) this.scopes.set(id, (scope = { revision: 0, groups: new Map() }))
    return scope
  }
  private touch(id: string) {
    this.scope(id).revision++
    this.stale.add(id)
  }
}
const empty = new Map<string, Box>()
function same(target: { axis: Target['axis']; box?: Box }, box: Box, tolerance: number) {
  const old = target.box
  if (!old) return false
  return (
    (target.axis === 'y' || Math.abs(old.width - box.width) < tolerance) &&
    (target.axis === 'x' || Math.abs(old.height - box.height) < tolerance)
  )
}
// Something to stop at inside a lane, which can be somewhere that isn't drawn. The
// distances are from the start of the pane's first column.
export interface LaneItem {
  key: string
  from: number
  to: number
}
type LaneReporter = Reporter & { reportItems: (items: readonly LaneItem[] | null) => void; items?: readonly LaneItem[] }
// One stable set of callbacks per cell, so passing them never redraws content.
export function reporters(meter: Meter, scope: () => string, away: (item: string) => boolean) {
  const made = new Map<string, Map<string, LaneReporter>>()
  return {
    get(group: string, item: string) {
      let row = made.get(item)
      if (!row) made.set(item, (row = new Map()))
      let reporter = row.get(group)
      if (!reporter) {
        const next: LaneReporter = {
          reportWidth: (n) => meter.reportSize(scope(), group, item, 'width', n, away(item)),
          reportHeight: (n) => meter.reportSize(scope(), group, item, 'height', n, away(item)),
          reportItems: (items) => void (next.items = items ?? undefined),
        }
        row.set(group, (reporter = next))
      }
      return reporter
    },
    retain(has: (item: string) => boolean) {
      for (const item of made.keys()) if (!has(item)) made.delete(item)
    },
  }
}
export const cellGroup = (pane: string, column: string) => 'cell' + JSON.stringify([pane, column])
export const laneGroup = (pane: string) => 'lane' + JSON.stringify([pane])
// Columns with the same classes share one border sample.
export const sideGroup = (pane: string, className: string) => 'side' + JSON.stringify([pane, className])
export const ruleGroup = (pane: string, list: string) => 'rule' + JSON.stringify([pane, list])
