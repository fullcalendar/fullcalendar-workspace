/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import './fullgrid.module.css'
import { keepSurface, paperRoles, project, type PaperRoles } from './project'
import { canvas, css, paneDims, paneRuns, paperRows, type PaperCell, type PaperRow } from './paper'
import { createContext, Fragment, type ReactNode as Content, type Ref } from 'react'
import { useContext, useMemo, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect as useLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { guid } from '../util/misc'
import { Axis, Slice, isFit, runs, type Range, type Size } from './core'
import { Channel, Page, type Height, type Registry, revealInPage, type Section } from './browser'
import { Keeper, type Align } from './keeper'
import { Controller, type GridHandle, type Place, type ScrollEvent } from './controller'
import { cellGroup, laneGroup, reporters, sideGroup, type LaneItem, type Meter, type Target } from './measure'
import { borderProbes, isAuto, isFlow, isKnown, isStack, rowExpander, rowSolver, sized, type ExpandRows, type RowHeight, type RowSize } from './rows'

import { flatten, toggled, treeCells, visibleKey, type Expansion, type TreeCell, type TreeRows, type TreeSpec } from './tree'
import {
  type Track,
  type Cursor,
  type Surface,
  type ColumnBorderSide,
  type RowBorderSide,
  type DividerSpec,
  type RowClass,
  type RowClassArg,
  type Reporter,
  cellAt,
  exceeds,
  fitStrips,
  focusModel,
  hiddenFocus,
  moveFocus,
  ownerOf,
  treeColumn,
  type Geometry,
  isNarrow,
  announcedTiers,
  headCells,
  headSpans,
  tierIds,
  type HeadPlace,
  type TierSpec,
  laneKind,
  dividerClass,
  drawOffset,
  type SectionKind,
  layoutCache,
  type Layout,
  itemCache,
  keyboard,
  limitOf,
  overflowsX,
  scrollControls,
  rangeOf,
  rowKeys,
  rowClass,
  printEdge,
  merges,
  ownedCache,
  partition,
  revealCell,
  laneItems,
  itemKeeper,
  stopsOf,
  lookOf,
  headLook,
  classNameOf,
  rowChanges,
  stretch,
  surface as makeSurface,
  unmeasured,
} from './model'
export type { LaneItem } from './measure'
export {
  type Surface,
  type ColumnBorderSide,
  type RowBorderSide,
  type RowClassArg,
  type Reporter,
  type GridHandle,
  type Align,
  type Layout,
  type Place,
  type ScrollEvent,
  type Expansion,
  type TreeCell,
  type TreeSpec,
  Axis,
  Slice,
  type Range,
  type Size,
  type Height,
}
// Cells of a bare grid report their own sizes.
export interface Cell<R> extends Partial<Reporter> {
  row: R
  index: number
  column: Column<R>
  isNarrow: boolean
  // Where the row is in a tree, and the props for the button that opens it.
  tree?: TreeCell
}
// Names, states and data for the element around the content. The grid's own ids,
// positions and spans win.
export interface Attrs {
  title?: string
  [name: `aria-${string}` | `data-${string}`]: string | number | boolean | undefined
}
export interface Heading<R> extends Partial<Reporter> {
  column: Column<R>
  isNarrow: boolean
  // The header row, for headers with several.
  row: any
  // The column's position in its pane, and how many it covers.
  index: number
  span: number
  // Every pane's columns, once they are measured.
  layout?: Layout
}
// A row of its own for one pane of a header. See TierSpec.
export interface Tier<R> extends TierSpec<Column<R>> {
  cell: (heading: Heading<R>) => Content
  attrs?: (place: HeadPlace<Column<R>>) => Attrs
}
export interface Column<R> {
  id: string
  header?: string | ((arg: Heading<R>) => Content)
  width?: Size
  field?: keyof R
  rowHeader?: boolean
  whiteSpace?: 'nowrap' | 'pre'
  // With false the arrow keys pass over the column.
  focusable?: boolean
  cell?: (cell: Cell<R>) => Content
  className?: string | ((cell: Cell<R>) => string)
  attrs?: (cell: Cell<R>) => Attrs
  mergeBy?: (row: R) => string | number | undefined
}
export interface Divider extends DividerSpec {
  content?: () => Content
  // Something to grab, over the strip on screen. Decorative copies, such as the ones
  // that get measured or printed, don't have it.
  handle?: (section: { id: string; kind: SectionKind }) => Content
  // Under a section, a strip for each pane, and the dividers between them continue.
  split?: boolean
}
// Columns that belong together. Every section of the grid has the same ones, and each
// group is a region of its own, which can scroll sideways.
export interface ColumnGroup<R> {
  id: string
  width?: Size
  columns: readonly Column<R>[]
  virtualX?: boolean
  laneHeader?: string
  columnBorderSide?: ColumnBorderSide
  dividerAfter?: Divider
  // Where paper starts inside a pane that is wider than its share. Without it,
  // paper shows what the screen was scrolled to. Only for a bare grid.
  printStart?: number
}
export interface LaneSizes {
  // Report the natural size of what a lane draws for one row and column.
  reporter: (row: number, column?: number) => Reporter
}
export type RowLane<R> = Surface & LaneSizes & {
  row: R
  index: number
  tree?: TreeCell
  // The room this row's stack needs. Used by automatic row heights.
  reportHeight: (height: number | null | undefined) => void
  // What the arrow keys walk through inside the lane, in order. Only for a lane that
  // doesn't draw what is scrolled away. Each element has its key as data-fg-item.
  reportItems: (items: readonly LaneItem[] | null) => void
}
export type ColumnLane<R> = Surface & LaneSizes & { column: Column<R>; index: number }
export type PaneLane = Surface & LaneSizes
export type View<R, Head extends boolean = false> = {
  crop?: boolean
  background?: (surface: Surface) => Content
  // Marks across all rows, in front of them. On screen only.
  overlay?: (surface: Surface) => Content
  // Attributes for the element around each lane, header or cell. For a cell they
  // replace the ones of its column.
  attrs?: (lane: { row?: R; column?: Column<R>; index: number }) => Attrs
  wide?: Wide<R>
  // Around the cells of a row, for state they share. Add nothing that takes space.
  row?: (row: { row: R; index: number; layout?: Layout; children: Content }) => Content
  // What this pane draws in the section, as one element. It moves with the content,
  // so the distance to its start is a position on both axes.
  canvasRef?: Ref<HTMLDivElement>
} & (
  | { rowLane: (item: RowLane<R>) => Content; columnLane?: never; paneLane?: never; cell?: never; className?: never; columns?: never }
  | {
      columnLane: (item: ColumnLane<R>) => Content
      rowLane?: never
      paneLane?: never
      cell?: never
      className?: never
      columns?: never
    }
  // One element for every row and column of the pane.
  | { paneLane: (item: PaneLane) => Content; rowLane?: never; columnLane?: never; cell?: never; className?: never; columns?: never }
  | ({ rowLane?: never; columnLane?: never; paneLane?: never } & (Head extends true
      ? HeadLook<R> & { columns?: { [column: string]: HeadLook<R> & { attrs?: (place: HeadPlace<Column<R>>) => Attrs } } }
      : CellLook<R> & { columns?: { [column: string]: CellLook<R> & { attrs?: (cell: Cell<R>) => Attrs } } })
    )
)
// What a section draws in its cells. Per column it wins over what is said for the
// whole group, which wins over the column's own. Each property on its own.
export interface CellLook<R> {
  cell?: (cell: Cell<R>) => Content
  className?: string | ((cell: Cell<R>) => string | undefined)
}
export interface HeadLook<R> {
  cell?: (heading: Heading<R>) => Content
  className?: string | ((place: HeadPlace<Column<R>>) => string | undefined)
}
// A group of columns in a header. They have a cell each, or share one.
export type HeadView<R> = View<R, true> & Merging<R>
interface Merging<R> {
  mergeBy?: TierSpec<Column<R>>['mergeBy']
  // Whether a cell has no name for its columns, such as the empty corner over an axis.
  plain?: TierSpec<Column<R>>['plain']
  // Several rows, instead of the ones that all panes share.
  tiers?: readonly Tier<R>[]
}
// Rows with one cell instead of one per column, such as the header of a group.
// Merged columns beside it stay.
export interface Wide<R> {
  when: (row: R, index: number) => boolean
  cell: (cell: Cell<R>) => Content
  attrs?: (cell: Cell<R>) => Attrs
}
interface Edges {
  rowBorderSide?: RowBorderSide
  dividerAfter?: Divider
  className?: string
  // Attributes for the section's element. On paper each row of a bare grid gets them.
  attrs?: { [name: string]: string | number | undefined }
  // Whether the grid describes these rows, when that differs from the rest of it.
  semantics?: boolean
  // Styles the empty space under the last row and beside the last column.
  fillerClassName?: string | ((place: 'bottom' | 'end') => string)
}
// A header has one row unless it gets its own.
export interface HeadProps<R = any> extends Edges {
  // Only for a grid with several heads.
  id?: string
  height?: RowHeight<R>
  sticky?: boolean
  rows?: readonly R[]
  rowKey?: keyof R | ((row: R) => string | number)
  estimate?: number
  views?: Record<string, HeadView<R>>
}
export interface BodyProps<R> extends Edges {
  id: string
  rows: readonly R[]
  rowKey: keyof R | ((row: R) => string | number)
  // The rows are the roots of a tree. Every other prop sees the ones on screen.
  tree?: TreeSpec<R>
  height?: Height
  rowHeight?: RowSize<R>
  expandRows?: ExpandRows<R>
  rowClassName?: RowClass<R>
  // More about a row, such as its name. For the element that has the row's role.
  rowAttrs?: (row: { row: R; rowKey: string | number; rowIndex: number }) => Attrs
  estimate?: number
  virtualY?: boolean
  // The rows are still loading. Whatever they replace keeps its place meanwhile.
  pending?: boolean
  views?: Record<string, View<R>>
  rowLabel?: string
  onWindowChange?: (range: { rows: Range; columns: Record<string, Range> }) => void
}
// A wrapper around sections, for a look and a role they share. On paper it is
// part of the table, and a head repeats on every page.
export interface GroupProps {
  kind: SectionKind
  className?: string
  attrs?: { [name: string]: string | number | undefined }
  repeat?: boolean
  children: Content
}
export interface GridProps<R> {
  // Names the table, or refer to an element that does. Needed for semantics.
  label?: string
  labelledBy?: string
  columnGroups: readonly ColumnGroup<R>[]
  children: Content
  direction?: 'ltr' | 'rtl'
  print?: boolean
  navigation?: 'read' | 'cells'
  className?: string
  // Bodies with a growing height share what the other sections leave.
  height?: number | string
  // Prefix for cell ids. Set it when separately rendered grids share a page.
  id?: string
  // Up to this many pixels of given width, every renderer gets `isNarrow`.
  narrowAt?: number
  // Read the width before drawing any content. For grids without server HTML.
  widthFirst?: boolean
  // All logical rows including the header. Announces the size of a server
  // response. Mounted sections replace it.
  rowCount?: number
  // The content draws its own borders and reports its sizes. On paper every row is
  // as tall as its content.
  bare?: boolean
  // Describe the table, its rows and cells to assistive technology. A bare grid
  // leaves that to its content by default.
  semantics?: boolean
  // Keep the shared scrollbar at the bottom of the page while the grid passes.
  stickyScrollbar?: boolean
  // Called once the grid knows how far it can scroll, and with null when it leaves.
  onReady?: (grid: GridHandle | null) => void
  // Called after a layout with new sizes, before it is painted.
  onLayout?: (layout: Layout) => void
}
type Scope = {
  bare: boolean
  semantic: boolean
  uid: string
  panes: readonly ColumnGroup<any>[]
  controller: Controller
  heights: { [section: string]: number }
  fill: boolean
  measured: boolean
  narrow: boolean
  layout?: Layout
  tracks: Track<ColumnGroup<any>>[]
  registry: Registry
  cols: number
  print: boolean
  tops: { [section: string]: number }
  cells: boolean
  active?: Cursor
  // The header cell around the focus.
  held?: Cursor
  gutter: number
  nativeBody?: string
  lastBody?: string
  railHeight: number
  revision: number
}
const Context = createContext<Scope | null>(null)
// Whether a section is inside a group that already is part of the table.
const Grouped = createContext(false)
function useGrid() {
  const scope = useContext(Context)
  if (!scope) throw Error('Section requires a Grid ancestor')
  return scope
}
function Rail(props: { channel: Channel; total: number; width: number; after: number }) {
  const { channel, total, width, after } = props
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => channel.connect(ref.current!), [channel])
  return (
    <div className="fg-rail" tabIndex={-1} ref={ref} style={{ width: width + 'px', marginInlineEnd: after + 'px' }}>
      <div style={{ width: total + 'px', height: '1px' }} />
    </div>
  )
}
function GridRoot<R>({
  label,
  labelledBy,
  columnGroups: panes,
  children,
  direction = 'ltr',
  navigation = 'read',
  print = false,
  className = '',
  height,
  id,
  narrowAt,
  widthFirst = false,
  rowCount = -1,
  bare = false,
  semantics = !bare,
  stickyScrollbar = false,
  onReady,
  onLayout,
}: GridProps<R>) {
  if (!label && !labelledBy && semantics) throw Error('A grid needs a label')
  const ref = useRef<any>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const gauge = useRef<HTMLDivElement>(null)
  const [auto] = useState(guid)
  const uid = id ?? auto
  const [screen, setScreen] = useState(unmeasured)
  // Only while it prints. The first draft on paper uses what the screen knows.
  const [paper, setPaper] = useState<Geometry | undefined>()
  const geometry = (print && paper) || screen
  const [revision, bump] = useState(0)
  const redraw = () => bump((n) => n + 1)
  const latest = useRef({ print, onLayout })
  useLayoutEffect(() => void (latest.current = { print, onLayout }))
  const remember = useMemo(layoutCache, [])
  const told = useRef<Layout | null>(null)
  const controller = useMemo(() => new Controller((next, onPaper) => {
    if (onPaper) setPaper(next)
    else setScreen(next)
    // State the consumer sets here joins the same commit.
    const { print, onLayout } = latest.current
    if (print || !next.ready || !onLayout) return
    const { panes, channels } = controller
    const layout = remember(controller.layout(panes, channels, next), next.heights)
    if (layout === told.current) return
    told.current = layout
    onLayout(layout)
  }, redraw), [])
  const { registry } = controller
  const [cursor, setCursor] = useState<Cursor>()
  const [held, hold] = useState<Cursor>()
  const keepItem = useMemo(itemKeeper, [])
  const cells = navigation === 'cells' && semantics
  const measured = geometry.width !== undefined
  const fill = height !== undefined && !print
  const strips = fitStrips(panes)
  const signature = JSON.stringify(panes.map((p) => p.id))
  const channels = useMemo(
    () => panes.map(() => new Channel('scrollLeft', direction === 'rtl' ? -1 : 1, redraw)),
    [signature, direction],
  )
  useLayoutEffect(() => controller.configure(panes, channels, fill, stickyScrollbar), [panes, channels, fill, stickyScrollbar])
  useLayoutEffect(
    () => {
      const stop = controller.connect(ref.current, print, ruler.current!, gauge.current!)
      return () => {
        stop()
        if (print) setPaper(undefined)
      }
    },
    [print, fill],
  )
  const narrow = isNarrow(geometry, narrowAt)
  useLayoutEffect(() => controller.meter.changeMode(narrow), [narrow])
  const layout = useMemo(() => controller.layout(panes, channels, geometry), [panes, channels, geometry])
  const known = geometry.ready && (bare || !print) ? remember(layout, geometry.heights) : undefined
  // Scrolling ahead of its event is only in the document. Take it before a new
  // layout writes the position back. A grid that was never painted has none.
  const placed = useRef({ layout, print })
  const painted = useRef(false)
  if (painted.current && (placed.current.layout !== layout || placed.current.print !== print)) for (const c of channels) c.flush()
  useLayoutEffect(() => {
    placed.current = { layout, print }
    painted.current = measured
  })
  const tracks = layout.tracks.map((t) => ({ ...t, range: rangeOf(t, print) }))
  useLayoutEffect(() => {
    if (!print) controller.slide(tracks)
  }, [layout, print])
  useLayoutEffect(() => {
    if (print || !geometry.ready || !onReady) return
    return controller.whenReady(ref.current, onReady)
  }, [print, geometry.ready])
  useLayoutEffect(() => {
    // New panes change the layout without a measurement.
    if (print || !known || !onLayout || told.current === known) return
    told.current = known
    onLayout(known)
  }, [known])
  const stops = useMemo(() => stopsOf(panes), [panes])
  const { active } = focusModel(registry, cursor, stops, cells)
  const { railHeight, nativeBody } = scrollControls(tracks, geometry)
  const scope: Scope = {
    uid,
    panes,
    controller,
    heights: geometry.heights,
    fill,
    measured,
    narrow,
    layout: known,
    tracks,
    registry,
    print,
    tops: geometry.tops,
    cells,
    active,
    held,
    gutter: geometry.gutter,
    railHeight,
    nativeBody,
    lastBody: geometry.lastBody,
    bare,
    semantic: semantics,
    cols: layout.cols,
    revision,
  }
  const probes = strips.length > 0 && <StripProbes panes={strips} meter={controller.meter} section="" kind="body" />
  const description = semantics && {
    role: !cells ? 'table' : registry.nested ? 'treegrid' : 'grid',
    'aria-label': label,
    'aria-labelledby': labelledBy,
    'aria-rowcount': registry.total ?? rowCount,
    'aria-colcount': layout.cols,
  } as const
  return (
    <Context.Provider value={scope}>
      {print && bare ? (
        <div ref={ref} dir={direction} className={'fg fg-bare fg-paper ' + className} data-narrow={narrow ? '' : undefined}
          {...(semantics && { ...description, role: 'table' })}>
          <div className="fg-ruler" aria-hidden="true">
            <div ref={ruler} />
          </div>
          <div className="fg-gauge" aria-hidden="true" ref={gauge} />
          {probes && <div className="fg-probes" aria-hidden="true">{probes}</div>}
          <table role="presentation">{children}</table>
        </div>
      ) : print ? (
        <table ref={ref} dir={direction} className={'fg fg-print ' + className} aria-label={label} aria-labelledby={labelledBy}>
          {probes && <caption className="fg-probes" aria-hidden="true">{probes}</caption>}
          <colgroup>
            {tracks.map((t) => [
              t.pane.columns.map((c, i) => (
                <col
                  key={t.pane.id + c.id}
                  style={{
                    width:
                      ((((t.x.edge(i + 1) - t.x.edge(i)) / t.x.total) * t.width) / layout.width) * 100 + '%',
                  }}
                />
              )),
              t.divider > 0 && <col key={'after-' + t.pane.id} style={{ width: t.divider + 'px' }} />,
            ])}
          </colgroup>
          {children}
        </table>
      ) : (
        <div
          ref={ref}
          dir={direction}
          className={'fg fg-screen ' + (bare ? 'fg-bare ' : '') + (fill ? 'fg-fill ' : '') + className}
          style={{ '--fg-rail-height': railHeight + 'px', height: typeof height === 'number' ? height + 'px' : height } as any}
          {...description}
          data-narrow={narrow ? '' : undefined}
          onKeyDown={(e) => keyboard(uid, registry, stops, direction, cells, e.currentTarget, e as any)}
          onFocusCapture={(e) => {
            // Without arrow keys it only matters where a cell could scroll away.
            if (!semantics || !(cells || panes.some((p) => p.virtualX) || registry.ordered.some((s) => s.virtual))) return
            if (cells) keepItem(e.currentTarget, e.target as HTMLElement)
            const at = ownerOf(uid, e.currentTarget, e.target as Element)
            const set = registry.ordered.some((s) => s.header && s.id === at?.section) ? hold : setCursor
            if (at) set((old) => (old && old.section === at.section && old.key === at.key && old.col === at.col ? old : at))
          }}
        >
          <div className="fg-ruler" aria-hidden="true">
            <div ref={ruler} />
          </div>
          <div className="fg-gauge" aria-hidden="true" ref={gauge} />
          {(!widthFirst || measured) && children}
          {!nativeBody && railHeight > 0 && (
            <div className={'fg-rails fg-split-rails' + (stickyScrollbar ? ' fg-sticky-rails' : '')}>
              {tracks.map((t) =>
                overflowsX(t) ? (
                  <Rail
                    key={t.pane.id}
                    channel={t.channel}
                    width={t.width}
                    after={t.divider}
                    total={t.x.total + t.filler}
                  />
                ) : (
                  <div key={t.pane.id} style={{ flex: 'none', width: t.width + t.divider + 'px' }} />
                ),
              )}
            </div>
          )}
        </div>
      )}
    </Context.Provider>
  )
}

function Port({
  track,
  y,
  height,
  children,
  native,
  scrollable,
  joined,
  flow,
  least,
  measure,
  canvasRef,
}: {
  track: Track<ColumnGroup<any>>
  y: Channel
  height: number
  children: Content
  native: boolean
  scrollable: boolean
  joined: boolean
  flow: boolean
  // A row in normal flow is at least this tall.
  least?: number
  // The first pane reads the height the browser gave to all of them.
  measure?: { meter: Meter; id: string }
  canvasRef?: Ref<HTMLDivElement>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, measure?.meter, measure && { scope: measure.id, group: 'flow', item: '', axis: 'y' })
  const reserved = scrollable ? track.filler : 0
  // It scrolls in neither direction, so bare content can reach over its edge.
  const still = !overflowsX(track) && (joined || !scrollable)
  // Nothing to listen to then. Browsers bring back an old offset once an element scrolls
  // again. Connecting replaces it.
  useLayoutEffect(() => (still ? undefined : track.channel.connect(ref.current!, joined ? undefined : y)), [track.channel, y, still, joined])
  return (
    <div
      className={native ? 'fg-port fg-native' : overflowsX(track) ? 'fg-port' : 'fg-port fg-extend'}
      data-still={still ? '' : undefined}
      tabIndex={-1}
      ref={ref}
      style={{ width: track.width - (native ? 0 : reserved) + 'px', overflowY: still ? undefined : scrollable && !joined ? 'auto' : 'hidden', minHeight: least && least + 'px' }}
    >
      <div
        className="fg-sheet"
        ref={canvasRef}
        style={{
          width: track.x.total + track.filler - reserved + 'px',
          height: flow ? undefined : `calc(${height}px + var(--fg-tail, 0px))`,
        }}
      >
        {children}
      </div>
    </div>
  )
}

// Report a natural box to the grid's shared read. The key names its logical
// owner, so a reused element starts a new contribution.
function useMeasure(ref: { current: Element | null }, meter: Meter | undefined, target: Target | undefined) {
  useLayoutEffect(
    () => (target ? meter!.watch(ref.current!, target) : undefined),
    [meter, target && JSON.stringify(target)],
  )
}
function Inner(props: { children: Content; meter: Meter; target?: Target; mode?: string }) {
  const { children, meter, target, mode } = props
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, meter, target)
  return (
    <div className={mode === 'pre' ? 'fg-inner fg-pre' : 'fg-inner'} ref={ref}>
      {children}
    </div>
  )
}
// A row in normal flow. The browser decides its height.
function StackRow({ meter, id, item, children, ...rest }: { meter: Meter; id: string; item: string; children: Content; [name: string]: unknown }) {
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, meter, { scope: id, group: 'flow', item, axis: 'y' })
  return <div {...rest} ref={ref}>{children}</div>
}
function Past({ meter, id, limit }: { meter: Meter; id: string; limit: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, meter, { scope: id, group: 'past', item: '', axis: 'y' })
  return <div className="fg-past" ref={ref} style={{ top: limit + 'px' }} />
}
function Probe(props: { meter: Meter; target: Target; className: string; edge?: string; children?: Content }) {
  const { meter, target, className, edge, children } = props
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, meter, target)
  return (
    <div className={className} data-fg-edge={edge} ref={ref}>
      {children}
    </div>
  )
}
// Every section draws a strip at the shared width. The natural width comes from
// a copy, so the shared result never feeds its own measurement.
function StripProbes(props: { panes: readonly ColumnGroup<any>[]; meter: Meter; section: string; kind: Kind }) {
  const { panes, meter, section, kind } = props
  return (
    <>
      {panes.map((pane) => (
        <Probe
          key={pane.id}
          meter={meter}
          className={'fg-strip-probe fg-pane-divider ' + dividerClass(pane.dividerAfter, section, kind)}
          target={{ scope: '', group: 'divider' + pane.id, item: section, axis: 'x' }}
        >
          {pane.dividerAfter!.content?.()}
        </Probe>
      ))}
    </>
  )
}
function PaneDivider({ pane, id, kind, width }: { pane: ColumnGroup<any>; id: string; kind: Kind; width: number | string }) {
  const divider = pane.dividerAfter!
  const { content, handle, size = 'fit' } = divider
  const strip = (extend: string) => (
    <div
      className={'fg-pane-divider ' + extend + dividerClass(divider, id, kind)}
      aria-hidden="true"
      data-fg-size={size === 'fit' ? undefined : ''}
      style={{ width: typeof width === 'number' ? width + 'px' : width }}
    >
      {content?.()}
    </div>
  )
  if (!handle) return strip('fg-extend ')
  return (
    <div className="fg-held fg-extend">
      {strip('')}
      <div className="fg-handle">{handle({ id, kind })}</div>
    </div>
  )
}
function SectionDivider({ divider, id, kind }: { divider: Divider; id: string; kind: Kind }) {
  const { size = 'fit', content, handle, split } = divider
  const { bare, print, tracks } = useGrid()
  const propsOf = (pane?: string) => ({
    className: 'fg-divider ' + dividerClass(divider, id, kind, pane),
    'data-fg-size': size === 'fit' ? undefined : '',
    style: size === 'fit' ? undefined : { height: size + 'px' },
  })
  if (split) {
    const dims = print && bare && paneDims(tracks)
    const row = tracks.map((t, i) => {
      const { style, ...own } = propsOf(t.pane.id)
      if (print && !bare)
        return [
          <td key={t.pane.id} {...own} style={style} colSpan={t.x.count}>{content?.()}</td>,
          t.divider > 0 && <td key={'after-' + t.pane.id} aria-hidden="true" className={'fg-pane-divider ' + dividerClass(t.pane.dividerAfter, id, kind)} />,
        ]
      return [
        <div key={t.pane.id} {...own} style={{ ...style, width: dims ? css(dims[i]) : t.width + 'px' }}>{content?.()}</div>,
        t.divider > 0 && <PaneDivider key={'after-' + t.pane.id} pane={dims ? { ...t.pane, dividerAfter: { ...t.pane.dividerAfter, handle: undefined } } : t.pane} id={id} kind={kind} width={t.divider} />,
      ]
    })
    if (print && !bare) return <tr>{row}</tr>
    const strip = <div className="fg-split">{row}</div>
    return print ? <tr><td>{strip}</td></tr> : strip
  }
  const props = propsOf()
  const plain = <div {...props}>{content?.()}</div>
  if (!print)
    return handle ? <div className="fg-held">{plain}<div className="fg-handle">{handle({ id, kind })}</div></div> : plain
  if (bare) return <tr><td>{plain}</td></tr>
  return (
    <tr>
      <td {...props} colSpan={tracks.reduce((n, t) => n + t.x.count + Number(t.divider > 0), 0)}>
        {content?.()}
      </td>
    </tr>
  )
}

type Kind = SectionKind
const filled = (value: Edges['fillerClassName'], place: 'bottom' | 'end') =>
  typeof value === 'function' ? value(place) : value
type AnyView<R> = HeadView<R> | (View<R> & { [name in keyof Merging<R>]?: undefined })
type From = AnyView<any> | Tier<any> | undefined
type SectionProps<R> = Omit<BodyProps<R>, 'views'> & { views?: Record<string, AnyView<R>>; kind: Kind; sticky?: boolean }

function label(column: Column<any>, arg: Omit<Heading<any>, 'column'>, view?: From): Content {
  const cell = headLook(view, column.id, arg.span, 'cell')
  if (cell) return cell({ column, ...arg })
  return typeof column.header === 'function' ? column.header({ column, ...arg }) : column.header
}
function content<R>(item: Cell<R>, view?: AnyView<R>) {
  const render = lookOf(view, item.column.id, 'cell') ?? item.column.cell
  const field = item.column.field ?? item.column.id
  return render ? render(item) : String(item.row[field as keyof R] ?? '')
}

// The rows a pane of a header stacks, or the one it has.
const tiersOf = (view: AnyView<any> | undefined): readonly NonNullable<From>[] => view?.tiers ?? [view ?? {}]

const cellClass = <R,>(item: Cell<R>, view?: AnyView<R>) => classNameOf(lookOf(view, item.column.id, 'className') ?? item.column.className, item)
const cellAttrs = <R,>(item: Cell<R>, view?: AnyView<R>): Attrs | undefined => (lookOf(view, item.column.id, 'attrs') ?? item.column.attrs)?.(item)
const headClass = (from: From, place: HeadPlace<Column<any>>, span: number) =>
  classNameOf(headLook(from, place.column.id, span, 'className'), place)
const headAttrs = (from: From, place: HeadPlace<Column<any>>, span: number): Attrs | undefined =>
  headLook(from, place.column.id, span, 'attrs')?.(place)

const ignore = () => {}
const deaf = { reportWidth: ignore, reportHeight: ignore }
const unheard = { ...deaf, reporter: () => deaf }
function PrintSection<R>({
  config,
  y,
  spans,
  keys,
  cellOf,
  treeOf,
}: {
  config: SectionProps<R>
  y: Axis
  spans: Map<Column<R>, ReturnType<typeof runs>>
  keys: ReturnType<typeof rowKeys>
  cellOf: (pane: ColumnGroup<R>, column: Column<R>, i: number) => Cell<R>
  treeOf: (i: number) => TreeCell | undefined
}) {
  const { tracks, narrow, layout } = useGrid()
  const { rows, kind, views, rowBorderSide = 'bottom', dividerAfter } = config
  const depth = kind === 'head' ? Math.max(1, ...tracks.map((t) => views?.[t.pane.id]?.tiers?.length ?? 0)) : 1
  // A header with tiers has a row for each. The last one of a pane fills what is left.
  function tierCells(t: Track<ColumnGroup<any>>, n: number) {
    const from = tiersOf(views?.[t.pane.id])
    if (n >= from.length) return null
    const rowSpan = n + 1 === from.length ? depth - n : 1
    return headCells(t.pane.columns, from[n].mergeBy, rows[0]).map(({ j, span }) => {
      const column = t.pane.columns[j]
      const Tag = from[n].plain?.({ row: rows[0], column, index: j }) ? 'td' : 'th'
      return (
        <Tag key={column.id} scope={Tag === 'th' ? (span > 1 ? 'colgroup' : 'col') : undefined} colSpan={span} rowSpan={rowSpan} {...headAttrs(from[n], { row: rows[0], column, index: j }, span)}
          className={[column.whiteSpace === 'pre' && 'fg-pre', 'id' in from[n] ? (from[n] as Tier<any>).className : headClass(from[n], { row: rows[0], column, index: j }, span)].filter(Boolean).join(' ') || undefined}
          data-fg-edge={printEdge(t, rowBorderSide, kind, !!dividerAfter, { row: n, rowSpan, rows: depth, col: j, colSpan: span })}>
          {label(column, { isNarrow: narrow, row: rows[0], index: j, span, layout }, from[n])}
        </Tag>
      )
    })
  }
  if (kind === 'head' && tracks.some((t) => views?.[t.pane.id]?.tiers))
    return (
      <TablePart kind={kind}>
        {Array.from({ length: depth }, (_, n) => (
          <tr key={n}>
            {tracks.map((t) => [
              tierCells(t, n),
              t.divider > 0 && <td key={'after-' + t.pane.id} aria-hidden="true" className={'fg-pane-divider ' + dividerClass(t.pane.dividerAfter, config.id, kind)}>{t.pane.dividerAfter!.content?.()}</td>,
            ])}
          </tr>
        ))}
        {dividerAfter && <SectionDivider divider={dividerAfter} id={config.id} kind={kind} />}
      </TablePart>
    )
  return (
    <TablePart kind={kind}>
      {rows.map((row, i) => (
        <tr key={i} {...config.rowAttrs?.({ row, rowKey: keys.raw[i], rowIndex: i })}>
          {tracks.map((t) => {
            const { pane, x, range } = t
            const view = views?.[pane.id]
            const shared = { columnBorderSide: t.side, rowBorderSide, isNarrow: narrow }
            const surface = makeSurface(x, y, range, { start: 0, end: rows.length }, true, shared)
            const line = (col: number, span: { rowSpan?: number; colSpan?: number } = {}) =>
              printEdge(t, rowBorderSide, kind, !!dividerAfter, { row: i, rows: rows.length, col, ...span })
            // The strip keeps its own column, so it breaks across pages with the row.
            const after = t.divider > 0 && (
              <td key={'after-' + pane.id} aria-hidden="true" className={'fg-pane-divider ' + dividerClass(pane.dividerAfter, config.id, kind)}
                data-fg-size={typeof pane.dividerAfter!.size === 'number' ? '' : undefined}>
                {pane.dividerAfter!.content?.()}
              </td>
            )
            if (view?.rowLane)
              return [
                <td colSpan={x.count} data-fg-edge={line(0, { colSpan: x.count })}>
                  <div className="fg-print-lane" style={{ height: y.edge(i + 1) - y.edge(i) + 'px' }}>
                    {view.rowLane({ ...surface, row, index: i, tree: treeOf(i), reportItems: () => {}, ...unheard })}
                  </div>
                </td>,
                after,
              ]
            if (view?.paneLane)
              return [
                !i && (
                  <td colSpan={x.count} rowSpan={rows.length} data-fg-edge={line(0, { colSpan: x.count, rowSpan: rows.length })}>
                    <div className="fg-print-lane" style={{ height: y.total + 'px' }}>
                      {view.paneLane({ ...surface, ...unheard })}
                    </div>
                  </td>
                ),
                after,
              ]
            const wide = view?.wide?.when(row, i)
            const merged = kind === 'head' ? headSpans(pane.columns, view?.mergeBy, row) : undefined
            const [from, across] = [pane.columns.findIndex((c) => !spans.has(c)), pane.columns.filter((c) => !spans.has(c)).length]
            const cellAt = (column: Column<R>, j: number) => {
              if (wide && j > from && !spans.has(column)) return null
              if (kind === 'head' && !view?.columnLane) {
                if (merged && merged.start[j] !== j) return null
                const span = merged?.span[j] ?? 1
                const place = { row, column, index: j }
                const Tag = view?.plain?.(place) ? 'td' : 'th'
                return (
                  <Tag className={[column.whiteSpace === 'pre' && 'fg-pre', headClass(view, place, span)].filter(Boolean).join(' ') || undefined} scope={Tag === 'th' ? (span > 1 ? 'colgroup' : 'col') : undefined} colSpan={span} {...headAttrs(view, place, span)} data-fg-edge={line(j, { colSpan: span })}>
                    {label(column, { isNarrow: narrow, row, index: j, span, layout }, view)}
                  </Tag>
                )
              }
              if (view?.columnLane)
                return i ? null : (
                  <td rowSpan={rows.length} data-fg-edge={line(j, { rowSpan: rows.length })}>
                    <div className="fg-print-lane" style={{ height: y.total + 'px' }}>
                      {view.columnLane({ ...surface, column, index: j, ...unheard })}
                    </div>
                  </td>
                )
              const run = spans.get(column)
              if (run && run.start[i] !== i) return null
              const item = cellOf(pane, column, i)
              if (wide && !run)
                return (
                  <th colSpan={across} className={rowClass(config.rowClassName, rows, keys, i, 1, narrow)} {...view!.wide!.attrs?.(item)} data-fg-edge={line(j, { colSpan: across })}>
                    {view!.wide!.cell(item)}
                  </th>
                )
              const CellTag = column.rowHeader ? 'th' : 'td'
              const rowSpan = run?.span[i]
              const own = cellClass(item, view)
              const rowCls = rowClass(config.rowClassName, rows, keys, i, rowSpan ?? 1, narrow, run && column)
              return (
                <CellTag
                  rowSpan={rowSpan}
                  className={[rowCls, own, column.whiteSpace === 'pre' && 'fg-pre'].filter(Boolean).join(' ')}
                  {...cellAttrs(item, view)}
                  data-fg-edge={line(j, { rowSpan })}
                >
                  {content(item, view)}
                </CellTag>
              )
            }
            const cells = partition(pane.columns, spans).map(({ key, start, end, merged }) => {
              const own = pane.columns.slice(start, end).map((column, n) => cellAt(column, start + n))
              return <Fragment key={key}>{view?.row && !merged ? view.row({ row, index: i, children: own }) : own}</Fragment>
            })
            return [cells, after]
          })}
        </tr>
      ))}
      {dividerAfter && <SectionDivider divider={dividerAfter} id={config.id} kind={kind} />}
    </TablePart>
  )
}

function TablePart({ kind, className, attrs, repeat, children }: GroupProps) {
  const inside = useContext(Grouped)
  if (inside) return <>{children}</>
  const Tag = kind === 'head' ? 'thead' : kind === 'foot' ? 'tfoot' : 'tbody'
  return (
    <Tag {...attrs} className={className} data-fg-once={repeat === false ? '' : undefined}>
      <Grouped.Provider value={true}>{children}</Grouped.Provider>
    </Tag>
  )
}
export function Group(props: GroupProps) {
  const { bare, print, semantic } = useGrid()
  if (print) return <TablePart {...props} attrs={{ role: bare && semantic ? 'rowgroup' : undefined, ...props.attrs }} />
  return (
    <div role={semantic ? 'rowgroup' : undefined} {...props.attrs} className={props.className}>
      <Grouped.Provider value={true}>{props.children}</Grouped.Provider>
    </div>
  )
}

// Rows of a printed bare grid. The browser sizes and breaks them, so nothing here
// has a height. See paper.ts.
function PaperSection<R>({
  config,
  root,
  y,
  spans,
  keys,
  areaOf,
  sizesOf,
  heightOf,
  itemsOf,
  cellOf,
  treeOf,
  roles,
  tiered,
  once,
}: {
  config: SectionProps<R>
  root: { current: any }
  y: Axis
  spans: Map<Column<R>, ReturnType<typeof runs>>
  keys: ReturnType<typeof rowKeys>
  areaOf: (track: Track<ColumnGroup<R>>) => Surface
  sizesOf: (pane: ColumnGroup<R>) => LaneSizes
  heightOf: (pane: ColumnGroup<R>, i: number) => Reporter['reportHeight']
  itemsOf: (pane: ColumnGroup<R>, i: number) => RowLane<R>['reportItems']
  cellOf: (pane: ColumnGroup<R>, column: Column<R>, i: number) => Cell<R>
  treeOf: (i: number) => TreeCell | undefined
  roles: PaperRoles | undefined
  // How many rows the panes of a header stack inside its only one.
  tiered: number
  once: (owner: object, key: string, make: () => Content) => Content
}) {
  const grid = useGrid()
  const { tracks, tops, narrow } = grid
  const { id, rows, kind, views, dividerAfter } = config
  const kinds = tracks.map((t) => laneKind(views?.[t.pane.id]))
  // A lane over every row keeps them together. The other panes stack theirs.
  const whole = kinds.some((k) => k === 'pane' || k === 'column')
  if (whole && rows.length > 1 && kinds.includes('cells')) throw Error('Cells of a printed bare grid need lanes that span one row')
  const isCells = (pane: string) => laneKind(views?.[pane]) === 'cells'
  const isWide = (pane: string, i: number) => !!views?.[pane]?.wide?.when(rows[i], i)
  function covers(id: string, i: number) {
    const { columns } = tracks.find((t) => t.pane.id === id)!.pane
    if (kind === 'head') return headSpans(columns, views?.[id]?.mergeBy, rows[i])?.start
    if (!isWide(id, i)) return
    const first = columns.findIndex((c) => !spans.has(c))
    return columns.map(() => first)
  }
  const strips = paperRows<Column<R>, ColumnGroup<R>>(tracks, whole ? Math.min(1, rows.length) : rows.length, isCells, spans, covers)
  const dims = paneDims(tracks)

  function cell(t: Track<ColumnGroup<R>>, j: number, i: number, width: string, wide = false) {
    const { pane } = t
    const column = pane.columns[j]
    const view = views?.[pane.id]
    const key = pane.id + '-' + column.id
    if (kind === 'head') return heading(t, j, i, width, view)
    const item = cellOf(pane, column, i)
    const role = roles?.cell(t, j, i, wide ? pane.columns.filter((c) => !spans.has(c)).length : 1)
    return (
      <div key={key} className={'fg-cell ' + (wide ? '' : cellClass(item, view))} {...(wide ? view!.wide!.attrs?.(item) : cellAttrs(item, view))} {...role} style={{ width }}>
        {once(item, pane.id + (wide ? '-wide' : ''), () => wide ? view!.wide!.cell(item) : content(item, view))}
      </div>
    )
  }
  // A header cell, of a tier or of the pane's only row.
  function heading(t: Track<ColumnGroup<R>>, j: number, i: number, width: string, from: From) {
    const { columns, id } = t.pane
    const column = columns[j]
    const row = rows[grid.print && views?.[id]?.tiers ? 0 : i]
    const span = headSpans(columns, from?.mergeBy, row)?.span[j] ?? 1
    // Under a single name the tiers are decoration, and the element around them has the role.
    const tier = from && 'id' in from
    return (
      <div key={id + '-' + column.id} className={'fg-cell ' + headClass(from, { row, column, index: j }, span)} {...headAttrs(from, { row, column, index: j }, span)} {...(tier && t.pane.laneHeader ? undefined : roles?.cell(t, j, i, span))} style={{ width }}>
        {once(grid.layout ?? column, id + '-' + column.id + '-' + i, () => label(column, { isNarrow: narrow, row, index: j, span, layout: grid.layout, ...sizesOf(t.pane).reporter(0, j) }, from))}
      </div>
    )
  }
  const px = (t: Track<ColumnGroup<R>>, from: number, to: number) => t.x.edge(to) - t.x.edge(from) + 'px'
  function lane(t: Track<ColumnGroup<R>>, i: number): Content {
    const { pane } = t
    const { tiers, mergeBy } = views?.[pane.id] ?? {}
    if (tiers)
      return (
        <div className="fg-tiers">
          {tiers.map((tier, n) => (
            <div key={tier.id} className={'fg-tier ' + (tier.className ?? '')} aria-hidden={roles && pane.laneHeader ? true : undefined} style={{ minHeight: tier.minHeight && tier.minHeight + 'px' }}>
              {headCells(pane.columns, tier.mergeBy, rows[0]).map(({ j, span }) =>
                heading(t, j, n, canvas(t) ? px(t, j, j + span) : ((t.x.edge(j + span) - t.x.edge(j)) / t.x.total) * 100 + '%', tier))}
            </div>
          ))}
        </div>
      )
    if (kind === 'head' && isCells(pane.id)) return headCells(pane.columns, mergeBy, rows[i]).map(({ j, span }) => heading(t, j, i, px(t, j, j + span), views?.[pane.id]))
    if (isCells(pane.id)) {
      return within(pane, i, isWide(pane.id, i) ? cell(t, 0, i, px(t, 0, t.x.count), true) : pane.columns.map((_, j) => cell(t, j, i, px(t, j, j + 1))))
    }
    const view = views![pane.id]
    const area = areaOf(t)
    const sizes = sizesOf(pane)
    if (view.paneLane) return once(area, 'pane', () => view.paneLane!({ ...area, ...sizes }))
    if (view.columnLane)
      return pane.columns.map((column, j) => (
        <div key={column.id} className="fg-lane" {...view.attrs?.({ column, index: j })} {...roles?.cell(t, j, i)}
          style={{ width: ((t.x.edge(j + 1) - t.x.edge(j)) / t.x.total) * 100 + '%' }}>
          {once(area, column.id, () => view.columnLane!({ ...area, ...sizes, column, index: j }))}
        </div>
      ))
    const draw = (i: number) =>
      once(area, 'row-' + keys.list[i], () =>
        view.rowLane!({ ...area, ...sizes, row: rows[i], index: i, tree: treeOf(i), reportHeight: heightOf(pane, i), reportItems: itemsOf(pane, i) }),
      )
    if (!whole) return draw(i)
    return (
      <div>
        {rows.map((_, i) => (
          <div key={keys.list[i]} className="fg-lane" style={{ height: y.edge(i + 1) - y.edge(i) + 'px' }}>
            {draw(i)}
          </div>
        ))}
      </div>
    )
  }
  // The cells of a pane, inside what their row shares.
  function within(pane: ColumnGroup<R>, i: number, children: Content) {
    const { row } = views?.[pane.id] ?? {}
    return row ? row({ row: rows[i], index: i, layout: grid.layout, children }) : children
  }
  // The element around a lane that covers its pane.
  function around(t: Track<ColumnGroup<R>>, i: number) {
    const view = views?.[t.pane.id]
    if (view?.tiers) return t.pane.laneHeader ? roles?.cell(t, 0, 0) : undefined
    if (!view?.rowLane && !view?.paneLane) return
    return { ...view.attrs?.(view.rowLane ? { row: rows[i], index: i } : { index: 0 }), ...roles?.cell(t, 0, i) }
  }
  const cropped = (t: Track<ColumnGroup<R>>, content: Content) => {
    const style = canvas(t)
    return style ? <div className="fg-sheet" style={style}>{content}</div> : content
  }
  const plain = roles && ({ role: 'presentation' } as const)
  function strip({ i, span, cells, rows: inner, width }: PaperRow<Column<R>, ColumnGroup<R>>, outer: boolean): Content {
    return (
      <div
        key={keys.list[i]}
        ref={outer && !i ? root : undefined}
        {...(outer && { ...config.attrs, ...(!inner && !tiered && roles?.row(i)) })}
        data-section={outer ? id : undefined}
        className={['fg-row', outer && config.className, !inner && rowClass(config.rowClassName, rows, keys, i, 1, narrow)].filter(Boolean).join(' ')}
      >
        {outer && (inner || tiered > 0) && roles && (
          <div className="fg-hidden" role="presentation">
            {(tiered ? roles.stacked() : roles.owned(i, span)).map((row) => <div key={row['aria-rowindex']} {...row} />)}
          </div>
        )}
        {paneRuns(cells).map((run) => {
          const drawn = run.map(slot)
          const { t, column } = 'divider' in run[0] ? ({} as Partial<PaperCell<Column<R>, ColumnGroup<R>>>) : run[0]
          return t && column && !spans.has(column) ? <Fragment key={'pane-' + t.pane.id}>{within(t.pane, i, drawn)}</Fragment> : drawn
        })}
        {inner && (
          <div key="rows" className="fg-rows" style={{ width }}>
            {inner.map((row) => strip(row, false))}
          </div>
        )}
      </div>
    )
    function slot(c: PaperRow<Column<R>, ColumnGroup<R>>['cells'][number]) {
          if ('divider' in c)
            return (
              <div key={c.key} aria-hidden="true" className={'fg-pane-divider ' + dividerClass(c.divider.dividerAfter, id, kind)}
                data-fg-size={typeof c.divider.dividerAfter!.size === 'number' ? '' : undefined} style={{ width: c.width }}>
                {c.divider.dividerAfter!.content?.()}
              </div>
            )
          const { t, column } = c
          if (!column)
            return (
              <div key={c.key} className="fg-port" {...around(t, i)} data-fg-crop={canvas(t) ? '' : undefined} style={{ width: c.width }}>
                {cropped(t, lane(t, i))}
              </div>
            )
          return cell(t, c.j, i, c.width, c.wide)
    }
  }
  // One layer behind all rows. It starts at the first one and passes every page.
  const layers = tracks.map((t, n) => {
    const { background } = views?.[t.pane.id] ?? {}
    if (!background) return null
    const before = dims.slice(0, n).reduce((a, d, i) => ({ px: a.px + d.px + tracks[i].divider, share: a.share + d.share }), { px: 0, share: 0 })
    const area = areaOf(t)
    return (
      <div key={'back-' + t.pane.id} className="fg-back" aria-hidden="true"
        style={{ top: (tops[id] ?? 0) + 'px', insetInlineStart: css(before), width: css(dims[n]) }}>
        {cropped(t, once(area, 'back', () => background(area)))}
      </div>
    )
  })
  return (
    <TablePart kind={kind} attrs={roles && { role: 'rowgroup' }}>
      {strips.length ? (
        strips.map((row, n) => (
          <tr key={keys.list[row.i]} {...plain}>
            <td {...plain}>
              {!n && layers}
              {strip(row, true)}
            </td>
          </tr>
        ))
      ) : (
        <tr>
          <td>
            {layers}
            <div ref={root} />
          </td>
        </tr>
      )}
      {dividerAfter && <SectionDivider divider={dividerAfter} id={id} kind={kind} />}
    </TablePart>
  )
}

function SectionRoot<R>(props: SectionProps<R>) {
  const { tree, id } = props
  const [choices, choose] = useState<Expansion>({})
  const expanded = tree?.expanded ?? choices
  const flat = useRef<TreeRows<R> | undefined>(undefined)
  flat.current = useMemo(() => tree && flatten(props.rows, props.rowKey, tree, expanded, id, flat.current), [props.rows, props.rowKey, tree, expanded, id])
  const { current: branches } = flat
  // From here on the rows are the ones with a place on screen.
  const config = useMemo(() => (branches ? { ...props, rows: branches.rows } : props), [props, branches])
  const { kind, rows, rowKey, estimate = 40, views, height, virtualY, rowLabel } = config
  const { rowBorderSide: side = 'bottom', dividerAfter } = config
  const grid = useGrid()
  const grouped = useContext(Grouped)
  const { uid, tracks, registry, cells, active, print, gutter, railHeight, nativeBody, controller, fill, narrow, bare } = grid
  const { meter } = controller
  const semantic = config.semantics ?? grid.semantic
  // Panes can stack rows of their own in a header.
  const tiers = kind === 'head' ? announcedTiers(grid.panes, views) : undefined
  const tiered = tiers?.length ?? 0
  const names = kind === 'head' ? tierIds(views) : new Set<string>()
  const size = sized(config.rowHeight ?? 40, grid.layout)
  const rowHeight = names.size && isAuto(size) ? 'content' : size
  const latest = useRef({ tree, expanded })
  useLayoutEffect(() => void (latest.current = { tree, expanded }))
  const readTree = useMemo(
    () =>
      treeCells({ click: 'onClick', tab: 'tabIndex' }, (key) => {
        const { tree, expanded } = latest.current
        const request = tree && toggled(flat.current!, expanded, key)
        if (!request) return
        if (!tree.expanded) choose(request.next)
        tree.onExpandedChange?.(request.next, request.change)
      }),
    [],
  )
  const treeOf = (i: number) => readTree(branches?.nodes[i], keys.list[i], cells)
  // Other printed tables size themselves. A bare one still measures its content.
  const idle = print && !bare
  if (!id) throw Error('A section needs a nonempty id')
  const head = kind === 'head'
  const root = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [, draw] = useState(0)
  const redraw = () => draw((n) => n + 1)
  const channel = useMemo(() => new Channel('scrollTop', 1, redraw, (n) => drawOffset(root.current, n)), [])
  const keeper = useMemo(() => new Keeper(channel), [])
  const page = useMemo(() => new Page(redraw), [])
  // Only a place that the grid scrolls itself stays where it is with other heights above.
  const learning = useRef(false)
  learning.current = !!virtualY && height !== undefined
  const learns = useMemo(() => () => learning.current && channel.still, [])
  const announced = tiers && JSON.stringify(tiers.map((t) => t.id))
  const keys = useMemo(() => branches?.keys ?? (announced ? rowKeys(JSON.parse(announced) as string[], String, id) : rowKeys(rows, rowKey, id)), [rows, rowKey, id, announced])
  const spans = useMemo(() => merges<R, Column<R>>(rows, head, grid.panes), [rows, head, grid.panes])
  const solve = useMemo(() => rowSolver<R, Column<R>>(meter), [meter])
  const expand = useMemo(() => rowExpander<R>(), [])
  // Rows this section draws now. The others only scrolled away.
  const drawn = useRef<(key: string) => boolean>(() => true)
  const report = useMemo(() => reporters(meter, () => id, (key) => !drawn.current(key)), [meter, id])
  const kindOf = (pane: string) => laneKind(views?.[pane])
  const input = { id, rows, keys, panes: grid.panes, kind: kindOf, spans, rowHeight, estimate, side, bare, paper: print, learns, stack: isStack({ rowHeight, panes: grid.panes, kind: kindOf, paper: print }, head) } as const
  const natural = solve(input)
  const limit = print && bare ? undefined : limitOf(height, natural.need, fill, grid.heights[id])
  // The browser already stretched the rows in normal flow.
  const y = input.stack ? natural : expand(natural, limit, config.expandRows, rows)
  const count = rowLabel ? Math.min(1, rows.length) : tiered || rows.length
  const total = rowLabel ? count : (branches?.total ?? count)
  // A row inside a collapsed branch leads to the closest one that shows.
  const resolve = (k: string) => (rowLabel ? k : visibleKey(k, keys.byKey, branches?.parents))
  const key = (i: number) => (rowLabel ? id : keys.list[i])
  const find = (k: string) => (rowLabel ? (k === id ? 0 : -1) : (keys.byKey.get(resolve(k) ?? '') ?? -1))
  const scrollable = exceeds(limit, natural.need)
  const unified = id === nativeBody
  // Without horizontal scrolling one native scroller holds every pane.
  const joined = scrollable && !tracks.some(overflowsX)
  // As in the grid, for the other axis.
  const pending = !!config.pending
  // An estimate of all of them placed nothing yet.
  const known = isKnown(input, meter)
  const placement = [limit, y, keys, print, scrollable, unified, joined, pending, known]
  const placed = useRef(placement)
  const painted = useRef(false)
  useLayoutEffect(() => void (painted.current = grid.measured))
  if (painted.current && placement.some((value, i) => value !== placed.current[i])) channel.flush()
  const spot = keeper.spot(y, keys, limit ?? y.total, resolve, pending)
  const virtual = !!virtualY && !print && !input.stack
  const paged = virtual && limit === undefined
  const visible = paged
    ? page.buffer.read(y, page.position, page.extent, true)
    : channel.buffer.read(y, spot.position, (limit ?? y.total) + (scrollable ? railHeight : 0), virtual)
  const treeCol = treeColumn(tracks)
  const seen = useRef(keys)
  let orphan = branches && seen.current !== keys && root.current && !print ? hiddenFocus(uid, root.current!.closest<HTMLElement>('.fg')!, id, resolve) : undefined
  if (orphan) {
    const at = cellAt(tracks, spans, (pane) => views?.[pane]?.wide, rows, find(orphan.key), cells ? orphan.col : treeCol)
    orphan = { ...orphan, key: keys.list[at.row], col: at.col }
  }
  const home = head ? grid.held : orphan && !cells ? orphan : active
  const focusRow = home?.section === id ? find(home.key) : -1
  useLayoutEffect(() => {
    seen.current = keys
    if (orphan) moveFocus(uid, root.current!.closest<HTMLElement>('.fg')!, orphan, cells)
  }, [keys])
  const partial = visible.start > 0 || visible.end < y.count
  drawn.current = (k) => {
    const i = keys.byKey.get(k) ?? -1
    return !partial || i === focusRow || (i >= visible.start && i < visible.end)
  }
  const section = useRef<Section | null>(null)
  const classOf = (column: Column<R>, pane: string) =>
    head
      ? headClass(tiered ? undefined : views?.[pane], { row: rows[0], column, index: 0 }, 1)
      : cellClass({ row: rows[0], index: 0, column, isNarrow: narrow }, views?.[pane])
  const isWide = (pane: string, i: number) => !!views?.[pane]?.wide?.when(rows[i], i)
  const state = {
    id,
    header: head,
    count,
    total,
    nested: !!branches && (total > rows.length || branches.parents.size > 0),
    semantic,
    virtual: !!virtualY,
    height,
    key,
    find,
    reveal: (row: number, col: number) => revealCell(cellAt(tracks, spans, (pane) => views?.[pane]?.wide, rows, row, col), () => rowLabel || (limit === undefined ? revealInPage(registry, root.current!, y.edge(row), y.edge(row + 1)) : state.aim(keys.list[row], 'nearest'))),
    items: (row: number, col: number) => {
      const t = tracks.filter((t) => t.offset <= col).pop()!
      return laneItems(t, report.get(laneGroup(t.pane.id), keys.list[row]).items)
    },
    aim: (key: string, align: Align, offset?: number) => {
      const to = resolve(key)
      return limit !== undefined && to !== undefined && keeper.aim(to, align, limit, offset)
    },
    first: () => (limit === undefined ? undefined : keeper.first(limit)),
    at: (px: number) => (px >= 0 && px < y.total ? { row: keys.list[y.index(px)], index: y.index(px) } : undefined),
    axis: () => y,
    natural: () => solve(input),
    known: () => isKnown(input, meter),
    placed: () => keeper.placed,
    owns: (key: string, column: Column<R>, pane: string) => {
      const i = keys.byKey.get(key)
      const run = spans.get(column)
      return names.has(key) || (i !== undefined && (run ? run.start[i] === i : !isWide(pane, i)))
    },
    line: (pane: string, column: Column<R>) =>
      rows.length ? (meter.group(id, sideGroup(pane, classOf(column, pane))).get('')?.width ?? 0) : 0,
    refresh: redraw,
    channel,
  }
  useLayoutEffect(() => {
    if (idle) return
    section.current = { ...state, node: root.current! }
    return controller.add(section.current)
  }, [id, registry, print])
  useLayoutEffect(() => {
    if (!idle) return () => meter.drop(id)
  }, [id, meter, idle])
  const data = useRef({ rows, keys })
  useLayoutEffect(() => {
    meter.prune(id, (key) => keys.byKey.has(key) || names.has(key), rowChanges(data.current, { rows, keys }), (key) =>
      rows[keys.byKey.get(key)!],
    )
    data.current = { rows, keys }
    report.retain((key) => keys.byKey.has(key) || names.has(key))
  }, [keys])
  // New data can change a mounted label without a new element.
  useLayoutEffect(() => meter.invalidate(id), [rows, grid.panes, views, config.rowClassName])
  useLayoutEffect(() => {
    if (idle || !section.current) return
    const old = section.current
    const changed = old.count !== count || old.total !== total || old.nested !== state.nested || old.semantic !== semantic || old.key(0) !== key(0)
    // On paper the first row stands for the section, and it can be a new one.
    Object.assign(old, state, { node: root.current! })
    if (changed) registry.sync()
    else if (!head && active?.section === id && find(active.key) < 0) registry.refresh()
    controller.check(old)
  })
  useLayoutEffect(() => {
    const port = joined ? root.current : rail.current
    return (!print && port && channel.connect(port)) || undefined
  }, [print, scrollable, unified, joined])
  useLayoutEffect(() => {
    if (print) return
    channel.resize(y.total - (limit ?? y.total), spot.position)
    keeper.settle(y, keys, limit ?? y.total, known, spot)
    controller.arrive()
    placed.current = placement
  }, placement)
  useLayoutEffect(() => (paged ? page.connect(root.current!) : undefined), [paged])
  const windowKey = JSON.stringify([visible, ...tracks.map((t) => [t.pane.id, t.range])])
  useLayoutEffect(() => {
    if (!print)
      config.onWindowChange?.({
        rows: visible,
        columns: Object.fromEntries(tracks.map((t) => [t.pane.id, t.range])),
      })
  }, [windowKey, print])
  const items = useMemo(() => itemCache<R, Column<R>>(narrow), [props.rows, narrow])
  const surfaces = useMemo(() => new Map<string, Surface>(), [])
  // A layout commit keeps the same props. Reuse the content it can't affect.
  const once = useMemo(() => ownedCache<Content>(), [props, grid.panes, narrow])
  const tail = !unified && !joined && id === grid.lastBody ? railHeight : 0
  const fills = y.count > 0 && (!bare || !!config.fillerClassName)
  const roomy = fills && (tail > 0 || (limit !== undefined && (!bare || limit > y.total + 0.5)))
  // The other panes continue beside the bar of the last one.
  const level = fills && unified && railHeight > 0
  // Only ask for the class of a filler that shows. The space beside the columns
  // is what a scrolling body gives to its bar.
  const { fillerClassName } = config
  const below = useMemo(() => (roomy || level) && filled(fillerClassName, 'bottom'), [roomy || level, fillerClassName])
  const open = !scrollable && tracks.some((t) => t.filler > 0)
  const beside = useMemo(() => open && filled(fillerClassName, 'end'), [open, fillerClassName])
  const sizesOf = (pane: ColumnGroup<R>): LaneSizes => ({
    reporter: (i, j = 0) => report.get(cellGroup(pane.id, pane.columns[j].id), keys.list[i]),
  })
  const cellOf = (pane: ColumnGroup<R>, column: Column<R>, i: number, size?: Reporter) => items.read(column, pane.id, keys.list[i], rows[i], i, size, treeOf(i))
  if (idle) return <PrintSection config={config} y={y} spans={spans} keys={keys} cellOf={cellOf} treeOf={treeOf} />
  const heightOf = (pane: ColumnGroup<R>, i: number) => report.get(laneGroup(pane.id), keys.list[i]).reportHeight
  const itemsOf = (pane: ColumnGroup<R>, i: number) => report.get(laneGroup(pane.id), keys.list[i]).reportItems
  const extraOf = config.rowAttrs && ((i: number) => config.rowAttrs!({ row: rows[i], rowKey: keys.raw[i], rowIndex: i }))
  registry.claim(id, total)
  if (print) {
    const sides = { rowBorderSide: side, isNarrow: narrow, layout: grid.layout }
    return (
      <PaperSection
        config={config}
        root={root}
        y={y}
        spans={spans}
        keys={keys}
        areaOf={(t) => keepSurface(surfaces, t.pane.id, makeSurface(t.x, y, t.range, visible, true, { ...sides, columnBorderSide: t.side }))}
        sizesOf={sizesOf}
        heightOf={heightOf}
        itemsOf={itemsOf}
        cellOf={(pane, column, i) => cellOf(pane, column, i, sizesOf(pane).reporter(i, pane.columns.indexOf(column)))}
        treeOf={treeOf}
        roles={
          semantic
            ? paperRoles<Column<R>, ColumnGroup<R>>({
                views, tiered, data: rows,
                tracks, uid, id, keys: keys.list, spans, isWide, isLane: (pane) => kindOf(pane) !== 'cells', head, rowLabel, start: registry.offset(id), nodes: branches?.nodes, extra: extraOf,
              })
            : undefined
        }
        tiered={tiered}
        once={once}
      />
    )
  }
  const start = registry.offset(id)
  const flow = isFlow(rowHeight)
  const { stack } = input
  // Rows only fill a height that doesn't come from them.
  const assigned = typeof height === 'object' && !fill ? undefined : limit
  const room = config.expandRows && (assigned ?? (height as { min?: number } | undefined)?.min)
  const grows = (i: number) => (typeof config.expandRows === 'function' ? config.expandRows(rows[i], i) : !!config.expandRows)
  const { ports, proxies, attrs: role } = project<Column<R>>({
    tracks,
    y,
    visible,
    spans,
    keys: keys.list,
    views,
    id,
    uid,
    head,
    rowLabel,
    cells,
    active: home,
    focusRow,
    side,
    isNarrow: narrow,
    layout: grid.layout,
    bare,
    semantic,
    flow,
    stretch: stack ? (i) => stretch(rowHeight === 'content' ? 0 : (rowHeight as { min: number }).min, grows(i)) : undefined,
    extra: extraOf,
    surfaces,
    data: rows,
    nodes: branches?.nodes,
    levels: cells && state.nested,
    treeCol,
    grouped,
    start,
    total,
    tiered,
  })
  items.trim(ports, keys.list)
  // Before the first measurement the browser shares the height.
  const grow = typeof height === 'object' && fill && !grid.measured ? (height.grow ?? 1) : undefined
  const outer = (limit ?? y.total) + (unified ? railHeight : 0) + 'px'
  const strips = fitStrips(grid.panes)
  const auto = isAuto(rowHeight)
  const least = flow && !stack && rows.length && typeof rowHeight === 'object' ? rowHeight.min : undefined
  // Fit columns and automatic rows read the same natural box.
  function labelTarget(pane: string, column: Column<R>, item: string, wide = false): Target | undefined {
    const fit = isFit(column.width) && !wide
    if (!fit && !auto) return
    return { scope: id, group: cellGroup(pane, column.id), item, axis: fit && auto ? 'both' : fit ? 'x' : 'y', keep: true }
  }
  const fitClass = (column: Column<R>) => (isFit(column.width) ? 'fg-fit ' : '')
  const element = (
    <div
      key="section"
      className={'fg-section fg-' + kind + (flow ? ' fg-flow' : '') + (stack ? ' fg-stack' : '') + (dividerAfter ? ' fg-divided' : '') + (config.className ? ' ' + config.className : '')}
      ref={root}
      data-unified={unified ? '' : undefined}
      data-joined={joined ? '' : undefined}
      tabIndex={joined ? -1 : undefined}
      data-section={id}
      data-tail={tail ? '' : undefined}
      data-scrollable={scrollable ? '' : undefined}
      {...config.attrs}
      {...role}
      style={flow && (!stack || limit === undefined) ? undefined : grow === undefined ? { height: outer } : { flex: grow + ' 1 0px', minHeight: (height as any).min ?? 0 }}
    >
      {proxies.length > 0 && (
        <div className="fg-hidden" role={grouped ? 'presentation' : 'rowgroup'}>
          {proxies.map((p) => (
            <div key={p.key} {...p.attrs} aria-owns={p.owns} />
          ))}
        </div>
      )}
      {ports.map(({ t, area, nodes, lists, tiers: stacked, background }, i) => {
        const pane = t.pane
        const view = views?.[pane.id]
        const sizes = sizesOf(pane)
        const probes = borderProbes<R, Column<R>>(input, pane, classOf)
        // A header cell, of a tier or of a row that all panes have.
        function heading({ i, j, box, attrs, column, key, across }: (typeof nodes)[number], from: From) {
          const row = rows[tiered || stacked.length ? 0 : i]
          const arg = { isNarrow: narrow, row, index: j, span: across, layout: grid.layout }
          const item = stacked.length ? stacked[i].key : keys.list[i]
          return (
            <div key={key} className={'fg-cell ' + (across > 1 ? '' : fitClass(column)) + headClass(from, { row, column, index: j }, across)} style={box} {...headAttrs(from, { row, column, index: j }, across)} {...attrs}>
              {once(grid.layout ?? column, pane.id + '-' + column.id + '-' + item, () => bare ? label(column, { ...arg, ...report.get(cellGroup(pane.id, column.id), item) }, from) : (
                <Inner meter={meter} mode={column.whiteSpace} target={labelTarget(pane.id, column, item, across > 1)}>
                  {label(column, arg, from)}
                </Inner>
              ))}
            </div>
          )
        }
        return [
          <Port
            key={pane.id}
            track={t}
            y={channel}
            height={y.total}
            scrollable={scrollable}
            native={unified && t === tracks[tracks.length - 1]}
            joined={joined}
            flow={flow}
            least={least}
            measure={flow && !stack && !i ? { meter, id } : undefined}
            canvasRef={view?.canvasRef}
          >
            {probes.length > 0 && (
              <div key="probes" className="fg-probes" aria-hidden="true">
                {probes.map((p) => (
                  <Probe
                    key={p.group}
                    meter={meter}
                    className={
                      'fg-probe ' +
                      (p.kind === 'subrow'
                        ? 'fg-subrow ' + rowClass(config.rowClassName, rows, keys, p.index, p.span, narrow, p.merged)
                        : p.kind === 'lane'
                          ? 'fg-lane'
                          : 'fg-cell ' + p.className)
                    }
                    edge={p.edge}
                    target={{ scope: id, group: p.group, item: '', axis: p.axis }}
                  />
                ))}
              </div>
            )}
            {view?.background && (
              <div key="back" className="fg-back" aria-hidden="true" style={background}>
                {once(area, 'back', () => view.background!(area))}
              </div>
            )}
            {nodes.map((node) => {
              const { kind, i, j, box, attrs, column, key } = node
              const lane = kind === 'row' || kind === 'column' || kind === 'pane'
              const place = kind === 'row' ? { row: rows[i], index: i } : kind === 'column' ? { column, index: j } : { index: 0 }
              const props = { style: box, ...(lane && view!.attrs?.(place)), ...attrs }
              if (kind === 'header') return heading(node, view)
              if (kind === 'axis')
                return (
                  <div key={key} className={head ? 'fg-hidden' : 'fg-axis'} {...props}>
                    <span className="fg-hidden">{head ? pane.laneHeader : rowLabel}</span>
                  </div>
                )
              if (kind === 'row')
                return (
                  <div key={key} className="fg-lane" {...props}>
                    {once(area, 'row-' + keys.list[i], () =>
                      view!.rowLane!({
                        ...area,
                        ...sizes,
                        row: rows[i],
                        index: i,
                        tree: treeOf(i),
                        reportItems: itemsOf(pane, i),
                        reportHeight: bare
                          ? heightOf(pane, i)
                          : (height) =>
                              meter.report(id, laneGroup(pane.id), keys.list[i], height ?? undefined, rows[i], narrow),
                      }),
                    )}
                  </div>
                )
              if (kind === 'pane')
                return (
                  <div key={key} className="fg-lane" {...props}>
                    {once(area, 'pane', () => view!.paneLane!({ ...area, ...sizes }))}
                  </div>
                )
              return (
                <div key={key} className="fg-lane fg-column" {...props}>
                  {once(area, column.id, () => view!.columnLane!({ ...area, ...sizes, column, index: j }))}
                </div>
              )
            })}
            {stacked.length > 0 && (
              <div key="tiers" className="fg-tiers">
                {stacked.map(({ key, tier, cells }) => (
                  <div key={key} className={'fg-tier ' + (tier.className ?? '')} style={{ minHeight: tier.minHeight && tier.minHeight + 'px' }}>
                    {cells.map((node) => heading(node, tier as Tier<R>))}
                  </div>
                ))}
              </div>
            )}
            {lists.map((list) => (
              <div key={list.key} className="fg-list" style={stack && room ? { minHeight: room + 'px' } : undefined}>
                {list.rows.map((sub) => {
                  const props = {
                    className: 'fg-subrow ' + rowClass(config.rowClassName, rows, keys, sub.i, sub.span, narrow, list.merged),
                    'data-fg-edge': sub.edge,
                    style: sub.box,
                    ...sub.attrs,
                  }
                  const cells = sub.cells.map(({ i, j, box, attrs, column, key, span, wide }) => {
                      const item = cellOf(pane, column, i, bare ? sizes.reporter(i, j) : undefined)
                      const draw = () => (wide ? view!.wide!.cell(item) : content(item, view))
                      const cls = wide ? '' : cellClass(item, view)
                      return (
                        <div
                          key={key}
                          className={'fg-cell ' + (span > 1 ? 'fg-merged ' : '') + (wide ? 'fg-wide ' : fitClass(column)) + cls}
                          {...(wide ? view!.wide!.attrs?.(item) : cellAttrs(item, view))}
                          style={box}
                          {...attrs}
                        >
                          {once(item, pane.id + (wide ? '-wide' : ''), () => bare ? draw() : (
                            <Inner meter={meter} mode={column.whiteSpace} target={labelTarget(pane.id, column, keys.list[i], wide)}>
                              {draw()}
                            </Inner>
                          ))}
                        </div>
                      )
                    })
                  const inside = view?.row && !list.merged ? view.row({ row: rows[sub.i], index: sub.i, layout: grid.layout, children: cells }) : cells
                  return stack ? (
                    <StackRow key={sub.key} meter={meter} id={id} item={sub.key} {...props}>{inside}</StackRow>
                  ) : (
                    <div key={sub.key} {...props}>{inside}</div>
                  )
                })}
                {stack && assigned !== undefined && <Past meter={meter} id={id} limit={assigned} />}
              </div>
            ))}
            {view?.overlay && (
              <div key="over" className="fg-over" aria-hidden="true" style={background}>
                {once(area, 'over', () => view.overlay!(area))}
              </div>
            )}
            {(roomy || (level && t !== tracks[tracks.length - 1])) && (
              <div
                key="filler"
                className={'fg-bottom-filler' + (below ? ' ' + below : '')}
                aria-hidden="true"
                style={{ top: y.total + 'px' }}
              />
            )}
            {beside && t.filler > 0 && (
              <div key="end" className={'fg-end-filler ' + beside} aria-hidden="true" style={{ insetInlineStart: t.x.total + 'px' }} />
            )}
          </Port>,
          t.divider > 0 && (
            <PaneDivider key={'after-' + pane.id} pane={pane} id={id} kind={kind} width={t.divider} />
          ),
        ]
      })}
      {scrollable && !unified && !joined && (
        <div
          className={overflowsX(tracks[tracks.length - 1]) ? 'fg-y' : 'fg-y fg-extend'}
          ref={rail}
          tabIndex={-1}
          style={{ width: gutter + 'px' }}
        >
          <div style={{ height: `calc(${y.total}px + var(--fg-tail, 0px))`, width: '1px' }} />
        </div>
      )}
      {/* Last, so a query finds the visible strips first. */}
      {strips.length > 0 && (
        <div className="fg-probes" aria-hidden="true">
          <StripProbes panes={strips} meter={meter} section={id} kind={kind} />
        </div>
      )}
    </div>
  )
  const strip = dividerAfter && <SectionDivider key="divider" divider={dividerAfter} id={id} kind={kind} />
  // A sticky header takes its divider along.
  return config.sticky ? (
    <div className="fg-sticky">
      {element}
      {strip}
    </div>
  ) : (
    <>
      {element}
      {strip}
    </>
  )
}

const headerRows: any[] = [{ id: 'header' }]
export function Head<R = any>({ height = 40, rows = headerRows, rowKey = 'id' as any, id = 'head', ...rest }: HeadProps<R>) {
  return <SectionRoot {...rest} id={id} kind="head" rows={rows} rowKey={rowKey} rowHeight={height} />
}
export function Body<R>(props: BodyProps<R>) {
  return <SectionRoot {...props} kind="body" />
}
export function Foot<R>(props: BodyProps<R>) {
  return <SectionRoot {...props} kind="foot" />
}
export const Grid = Object.assign(GridRoot, { Head, Body, Foot, Group })
