/* eslint-disable */
// Generated from FullGrid by vendor-react.mjs. Edit it there.
import './fullgrid.module.css'
import { keepSurface, project } from './project'
import { canvas, css, paneDims, paperRows, type PaperRow } from './paper'
import { createContext, type ReactNode as Content } from 'react'
import { useContext, useMemo, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect as useLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { guid } from '../util/misc'
import { Axis, Slice, isFit, runs, type Range, type Size } from './core'
import { Channel, type Height, type Registry, type Section } from './browser'
import { Controller, type GridHandle, type Place, type ScrollEvent } from './controller'
import { cellGroup, laneGroup, reporters, sideGroup, type Meter, type Target } from './measure'
import { anchor, borderProbes, isAuto, isKnown, rowExpander, rowSolver, type ExpandRows, type RowHeight } from './rows'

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
  exceeds,
  fitStrips,
  focusModel,
  type Geometry,
  isNarrow,
  laneKind,
  dividerClass,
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
  revealCell,
  rowChanges,
  surface as makeSurface,
  unmeasured,
} from './model'
export {
  type Surface,
  type ColumnBorderSide,
  type RowBorderSide,
  type RowClassArg,
  type Reporter,
  type GridHandle,
  type Layout,
  type Place,
  type ScrollEvent,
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
}
export interface Heading<R> extends Partial<Reporter> {
  column: Column<R>
  isNarrow: boolean
  // The header row, for headers with several.
  row: any
  index: number
}
export interface Column<R> {
  id: string
  header?: string | ((arg: Heading<R>) => Content)
  width?: Size
  field?: keyof R
  rowHeader?: boolean
  whiteSpace?: 'nowrap' | 'pre'
  cell?: (cell: Cell<R>) => Content
  className?: string | ((cell: Cell<R>) => string)
  attrs?: (cell: Cell<R>) => {
    title?: string
    'aria-label'?: string
    'aria-describedby'?: string
    [key: `data-${string}`]: string
  }
  mergeBy?: (row: R) => string | number | undefined
}
export interface Divider extends DividerSpec {
  content?: () => Content
}
export interface Pane<R> {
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
  // The room this row's stack needs. Used by automatic row heights.
  reportHeight: (height: number | null | undefined) => void
}
export type ColumnLane<R> = Surface & LaneSizes & { column: Column<R>; index: number }
export type PaneLane = Surface & LaneSizes
export type View<R> = {
  crop?: boolean
  background?: (surface: Surface) => Content
} & (
  | { rowLane: (item: RowLane<R>) => Content; columnLane?: never; paneLane?: never; cell?: never }
  | {
      columnLane: (item: ColumnLane<R>) => Content
      rowLane?: never
      paneLane?: never
      cell?: never
    }
  // One element for every row and column of the pane.
  | { paneLane: (item: PaneLane) => Content; rowLane?: never; columnLane?: never; cell?: never }
  | { cell?: (cell: Cell<R>) => Content; rowLane?: never; columnLane?: never; paneLane?: never }
)
interface Edges {
  rowBorderSide?: RowBorderSide
  dividerAfter?: Divider
  className?: string
  // Attributes for the section element of a bare grid, such as a role. On paper
  // each of its rows gets them.
  attrs?: { [name: string]: string | number | undefined }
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
  views?: Record<string, View<R>>
}
export interface BodyProps<R> extends Edges {
  id: string
  rows: readonly R[]
  rowKey: keyof R | ((row: R) => string | number)
  height?: Height
  rowHeight?: RowHeight<R>
  expandRows?: ExpandRows<R>
  rowClassName?: RowClass<R>
  estimate?: number
  virtualY?: boolean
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
  // Names the table. Only a bare grid can go without one.
  label?: string
  panes: readonly Pane<R>[]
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
  // Only do layout. The content draws its own borders, brings its own roles and
  // reports its sizes. On paper every row is as tall as its content.
  bare?: boolean
  // Keep the shared scrollbar at the bottom of the page while the grid passes.
  stickyScrollbar?: boolean
  // Called once the grid knows how far it can scroll, and with null when it leaves.
  onReady?: (grid: GridHandle | null) => void
  // Called after a layout with new sizes, before it is painted.
  onLayout?: (layout: Layout) => void
}
type Scope = {
  bare: boolean
  uid: string
  panes: readonly Pane<any>[]
  controller: Controller
  heights: { [section: string]: number }
  fill: boolean
  measured: boolean
  narrow: boolean
  layout?: Layout
  tracks: Track<Pane<any>>[]
  registry: Registry
  cols: number
  print: boolean
  tops: { [section: string]: number }
  cells: boolean
  active?: Cursor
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
  panes,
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
  stickyScrollbar = false,
  onReady,
  onLayout,
}: GridProps<R>) {
  if (!label && !bare) throw Error('A grid needs a label')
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
  const cells = navigation === 'cells' && !bare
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
    if (!print) for (const t of tracks) t.channel.resize(t.x.total + t.filler - t.width)
  }, [layout, print])
  useLayoutEffect(() => {
    if (print || !geometry.ready || !onReady) return
    // Sections can commit after the grid. Wait until they know their limits too.
    let ready: boolean | undefined
    queueMicrotask(() => {
      if (ready === undefined) onReady(controller.handle(ref.current))
      ready ??= true
    })
    return () => {
      if (ready) onReady(null)
      ready = false
    }
  }, [print, geometry.ready])
  useLayoutEffect(() => {
    // New panes change the layout without a measurement.
    if (print || !known || !onLayout || told.current === known) return
    told.current = known
    onLayout(known)
  }, [known])
  const { active } = focusModel(registry, cursor, layout.cols)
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
    gutter: geometry.gutter,
    railHeight,
    nativeBody,
    lastBody: geometry.lastBody,
    bare,
    cols: layout.cols,
    revision,
  }
  const probes = strips.length > 0 && <StripProbes panes={strips} meter={controller.meter} section="" kind="body" />
  return (
    <Context.Provider value={scope}>
      {print && bare ? (
        <div ref={ref} dir={direction} className={'fg fg-bare fg-paper ' + className} data-narrow={narrow ? '' : undefined}>
          <div className="fg-ruler" aria-hidden="true">
            <div ref={ruler} />
          </div>
          <div className="fg-gauge" aria-hidden="true" ref={gauge} />
          {probes && <div className="fg-probes" aria-hidden="true">{probes}</div>}
          <table role="presentation">{children}</table>
        </div>
      ) : print ? (
        <table ref={ref} dir={direction} className={'fg fg-print ' + className} aria-label={label}>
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
          {...(!bare && {
            role: cells ? 'grid' : 'table',
            'aria-label': label,
            'aria-rowcount': registry.total ?? rowCount,
            'aria-colcount': layout.cols,
          })}
          data-narrow={narrow ? '' : undefined}
          onKeyDown={(e) => keyboard(uid, registry, layout.cols, direction, cells, e.currentTarget, e as any)}
          onFocusCapture={(e) => {
            const node = (e.target as HTMLElement).closest<HTMLElement>('[data-fg-col]')
            if (node)
              setCursor({
                section: node.dataset.fgSection!,
                key: node.dataset.fgKey!,
                col: Number(node.dataset.fgCol),
              })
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
  measure,
}: {
  track: Track<Pane<any>>
  y: Channel
  height: number
  children: Content
  native: boolean
  scrollable: boolean
  joined: boolean
  flow: boolean
  // The first pane reads the height the browser gave to all of them.
  measure?: { meter: Meter; id: string }
}) {
  const ref = useRef<HTMLDivElement>(null)
  useMeasure(ref, measure?.meter, measure && { scope: measure.id, group: 'flow', item: '', axis: 'y' })
  const reserved = scrollable ? track.filler : 0
  // It scrolls in neither direction, so bare content can reach over its edge.
  const still = !overflowsX(track) && (joined || !scrollable)
  // Browsers bring back an old offset once an element scrolls again. Connecting replaces it.
  useLayoutEffect(() => track.channel.connect(ref.current!, still || joined ? undefined : y), [track.channel, y, still, joined])
  return (
    <div
      className={native ? 'fg-port fg-native' : overflowsX(track) ? 'fg-port' : 'fg-port fg-extend'}
      data-still={still ? '' : undefined}
      tabIndex={-1}
      ref={ref}
      style={{ width: track.width - (native ? 0 : reserved) + 'px', overflowY: still ? undefined : scrollable && !joined ? 'auto' : 'hidden' }}
    >
      <div
        className="fg-sheet"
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
function StripProbes(props: { panes: readonly Pane<any>[]; meter: Meter; section: string; kind: Kind }) {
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
function PaneDivider({ pane, width, className }: { pane: Pane<any>; width: number; className: string }) {
  const { content, size = 'fit' } = pane.dividerAfter!
  return (
    <div
      className={'fg-pane-divider fg-extend ' + className}
      aria-hidden="true"
      data-fg-size={size === 'fit' ? undefined : ''}
      style={{ width: width + 'px' }}
    >
      {content?.()}
    </div>
  )
}
function SectionDivider({ divider, id, kind }: { divider: Divider; id: string; kind: Kind }) {
  const { size = 'fit', content } = divider
  const { bare, print, tracks } = useGrid()
  const props = {
    className: 'fg-divider ' + dividerClass(divider, id, kind),
    'data-fg-size': size === 'fit' ? undefined : '',
    style: size === 'fit' ? undefined : { height: size + 'px' },
  }
  const plain = <div {...props}>{content?.()}</div>
  if (!print) return plain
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
type SectionProps<R> = BodyProps<R> & { kind: Kind; sticky?: boolean }

function label(column: Column<any>, arg: Omit<Heading<any>, 'column'>, view?: View<any>) {
  if (view?.cell) return view.cell({ column, ...arg })
  return typeof column.header === 'function' ? column.header({ column, ...arg }) : column.header
}
function content<R>(item: Cell<R>, view?: View<R>) {
  const render = view?.cell ?? item.column.cell
  const field = item.column.field ?? item.column.id
  return render ? render(item) : String(item.row[field as keyof R] ?? '')
}

const ignore = () => {}
const deaf = { reportWidth: ignore, reportHeight: ignore }
const unheard = { ...deaf, reporter: () => deaf }
function PrintSection<R>({
  config,
  y,
  spans,
  keys,
}: {
  config: SectionProps<R>
  y: Axis
  spans: Map<Column<R>, ReturnType<typeof runs>>
  keys: ReturnType<typeof rowKeys>
}) {
  const { tracks, narrow } = useGrid()
  const { rows, kind, views, rowBorderSide = 'bottom', dividerAfter } = config
  return (
    <TablePart kind={kind}>
      {rows.map((row, i) => (
        <tr key={i}>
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
                    {view.rowLane({ ...surface, row, index: i, ...unheard })}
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
            const cells = pane.columns.map((column, j) => {
              if (kind === 'head' && !view?.columnLane)
                return (
                  <th scope="col" className={column.whiteSpace === 'pre' ? 'fg-pre' : undefined} data-fg-edge={line(j)}>
                    {label(column, { isNarrow: narrow, row, index: i }, view)}
                  </th>
                )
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
              const item = { row, column, index: i, isNarrow: narrow }
              const CellTag = column.rowHeader ? 'th' : 'td'
              const rowSpan = run?.span[i]
              const own = typeof column.className === 'function' ? column.className(item) : column.className
              const rowCls = rowClass(config.rowClassName, rows, keys, i, rowSpan ?? 1, narrow, run && column)
              return (
                <CellTag
                  rowSpan={rowSpan}
                  className={[rowCls, own, column.whiteSpace === 'pre' && 'fg-pre'].filter(Boolean).join(' ')}
                  {...column.attrs?.(item)}
                  data-fg-edge={line(j, { rowSpan })}
                >
                  {content(item, view)}
                </CellTag>
              )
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
  const { print } = useGrid()
  return print ? <TablePart {...props} /> : <div {...props.attrs} className={props.className}>{props.children}</div>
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
  cellOf,
  once,
}: {
  config: SectionProps<R>
  root: { current: any }
  y: Axis
  spans: Map<Column<R>, ReturnType<typeof runs>>
  keys: ReturnType<typeof rowKeys>
  areaOf: (track: Track<Pane<R>>) => Surface
  sizesOf: (pane: Pane<R>) => LaneSizes
  heightOf: (pane: Pane<R>, i: number) => Reporter['reportHeight']
  cellOf: (pane: Pane<R>, column: Column<R>, i: number) => Cell<R>
  once: (owner: object, key: string, make: () => Content) => Content
}) {
  const { tracks, tops, narrow } = useGrid()
  const { id, rows, kind, views, dividerAfter } = config
  const kinds = tracks.map((t) => laneKind(views?.[t.pane.id]))
  // A lane over every row keeps them together. The other panes stack theirs.
  const whole = kinds.some((k) => k === 'pane' || k === 'column')
  if (whole && rows.length > 1 && kinds.includes('cells')) throw Error('Cells of a printed bare grid need lanes that span one row')
  const isCells = (pane: string) => laneKind(views?.[pane]) === 'cells'
  const strips = paperRows<Column<R>, Pane<R>>(tracks, whole ? Math.min(1, rows.length) : rows.length, isCells, spans)
  const dims = paneDims(tracks)

  function cell({ pane }: Track<Pane<R>>, column: Column<R>, i: number, width: string) {
    const view = views?.[pane.id]
    const item = cellOf(pane, column, i)
    if (kind === 'head')
      return <div key={pane.id + '-' + column.id} className="fg-cell" style={{ width }}>{once(item, pane.id, () => label(column, item as Heading<any>, view))}</div>
    const own = typeof column.className === 'function' ? column.className(item) : column.className
    return (
      <div key={pane.id + '-' + column.id} className={'fg-cell ' + (own ?? '')} {...column.attrs?.(item)} style={{ width }}>
        {once(item, pane.id, () => content(item, view))}
      </div>
    )
  }
  function lane(t: Track<Pane<R>>, i: number): Content {
    const { pane } = t
    if (isCells(pane.id)) return pane.columns.map((column, j) => cell(t, column, i, t.x.edge(j + 1) - t.x.edge(j) + 'px'))
    const view = views![pane.id]
    const area = areaOf(t)
    const sizes = sizesOf(pane)
    if (view.paneLane) return once(area, 'pane', () => view.paneLane!({ ...area, ...sizes }))
    if (view.columnLane)
      return pane.columns.map((column, j) => (
        <div key={column.id} className="fg-lane" style={{ width: ((t.x.edge(j + 1) - t.x.edge(j)) / t.x.total) * 100 + '%' }}>
          {once(area, column.id, () => view.columnLane!({ ...area, ...sizes, column, index: j }))}
        </div>
      ))
    const draw = (i: number) =>
      once(area, 'row-' + keys.list[i], () =>
        view.rowLane!({ ...area, ...sizes, row: rows[i], index: i, reportHeight: heightOf(pane, i) }),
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
  const cropped = (t: Track<Pane<R>>, content: Content) => {
    const style = canvas(t)
    return style ? <div className="fg-sheet" style={style}>{content}</div> : content
  }
  function strip({ i, span, cells, rows: inner, width }: PaperRow<Column<R>, Pane<R>>, outer: boolean): Content {
    return (
      <div
        key={keys.list[i]}
        ref={outer && !i ? root : undefined}
        {...(outer && config.attrs)}
        data-section={outer ? id : undefined}
        className={['fg-row', outer && config.className, !inner && rowClass(config.rowClassName, rows, keys, i, 1, narrow)].filter(Boolean).join(' ')}
      >
        {cells.map((c) => {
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
              <div key={c.key} className="fg-port" data-fg-crop={canvas(t) ? '' : undefined} style={{ width: c.width }}>
                {cropped(t, lane(t, i))}
              </div>
            )
          return cell(t, column, i, c.width)
        })}
        {inner && (
          <div key="rows" style={{ width }}>
            {inner.map((row) => strip(row, false))}
          </div>
        )}
      </div>
    )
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
    <TablePart kind={kind}>
      {strips.length ? (
        strips.map((row, n) => (
          <tr key={keys.list[row.i]}>
            <td>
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

function SectionRoot<R>(config: SectionProps<R>) {
  const { id, kind, rows, rowKey, rowHeight = 40, estimate = 40, views, height, virtualY, rowLabel } = config
  const { rowBorderSide: side = 'bottom', dividerAfter } = config
  const grid = useGrid()
  const { uid, tracks, registry, cells, active, print, gutter, railHeight, nativeBody, controller, fill, narrow, bare } = grid
  const { meter } = controller
  // Other printed tables size themselves. A bare one still measures its content.
  const idle = print && !bare
  if (!id) throw Error('A section needs a nonempty id')
  const head = kind === 'head'
  const root = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [, draw] = useState(0)
  const redraw = () => draw((n) => n + 1)
  const channel = useMemo(() => new Channel('scrollTop', 1, redraw), [])
  const keys = useMemo(() => rowKeys(rows, rowKey, id), [rows, rowKey, id])
  const spans = useMemo(() => merges<R, Column<R>>(rows, head, grid.panes), [rows, head, grid.panes])
  const solve = useMemo(() => rowSolver<R, Column<R>>(meter), [meter])
  const expand = useMemo(() => rowExpander<R>(), [])
  const report = useMemo(() => reporters(meter, () => id), [meter, id])
  const kindOf = (pane: string) => laneKind(views?.[pane])
  const input = { id, rows, keys, panes: grid.panes, kind: kindOf, spans, rowHeight, estimate, side, bare, paper: print } as const
  const natural = solve(input)
  const limit = print && bare ? undefined : limitOf(height, natural.total, fill, grid.heights[id])
  const y = expand(natural, limit, config.expandRows, rows)
  const count = rowLabel ? Math.min(1, rows.length) : rows.length
  const key = (i: number) => (rowLabel ? id : keys.list[i])
  const find = (k: string) => (rowLabel ? (k === id ? 0 : -1) : (keys.byKey.get(k) ?? -1))
  const scrollable = exceeds(limit, natural.total)
  const unified = id === nativeBody
  // Without horizontal scrolling one native scroller holds every pane.
  const joined = scrollable && !tracks.some(overflowsX)
  // As in the grid, for the other axis.
  const placement = [limit, y, keys, print, scrollable, unified, joined]
  const placed = useRef(placement)
  const painted = useRef(false)
  useLayoutEffect(() => void (painted.current = grid.measured))
  if (painted.current && placement.some((value, i) => value !== placed.current[i])) channel.flush()
  // Keep the visible rows in place when the ones above them settle.
  // An estimate of all of them placed nothing yet.
  const known = isKnown(input, meter)
  const settled = useRef<{ y: Axis; keys: typeof keys } | undefined>(undefined)
  const old = settled.current
  const position = old && old.y !== y && sameList(old.keys.list, keys.list) ? anchor(old.y, y, channel.position) : channel.position
  const visible = channel.buffer.read(
    y,
    position,
    (limit ?? y.total) + (scrollable ? railHeight : 0),
    !!virtualY && limit !== undefined && !print,
  )
  const focusRow = active?.section === id ? find(active.key) : -1
  const section = useRef<Section | null>(null)
  const classOf = (column: Column<R>) =>
    head ? '' : typeof column.className === 'function' ? column.className({ row: rows[0], index: 0, column, isNarrow: narrow }) : (column.className ?? '')
  const state = {
    id,
    header: head,
    count,
    height,
    key,
    find,
    reveal: (row: number, col: number) => revealCell(tracks, y, channel, limit, rowLabel, spans, row, col),
    natural: () => solve(input),
    known: () => isKnown(input, meter),
    owns: (key: string, column: Column<R>) => {
      const i = keys.byKey.get(key)
      const run = spans.get(column)
      return i !== undefined && (!run || run.start[i] === i)
    },
    line: (pane: string, column: Column<R>) =>
      rows.length ? (meter.group(id, sideGroup(pane, classOf(column))).get('')?.width ?? 0) : 0,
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
    meter.prune(id, (key) => keys.byKey.has(key), rowChanges(data.current, { rows, keys }), (key) =>
      rows[keys.byKey.get(key)!],
    )
    data.current = { rows, keys }
    report.retain((key) => keys.byKey.has(key))
  }, [keys])
  // New data can change a mounted label without a new element.
  useLayoutEffect(() => meter.invalidate(id), [rows, grid.panes, views, config.rowClassName])
  useLayoutEffect(() => {
    if (idle || !section.current) return
    const old = section.current
    const changed = old.count !== count || old.key(0) !== key(0)
    // On paper the first row stands for the section, and it can be a new one.
    Object.assign(old, state, { node: root.current! })
    if (changed) registry.sync()
    controller.check(old)
  })
  useLayoutEffect(() => {
    if (print) return
    const port = joined ? root.current : rail.current
    const off = port && channel.connect(port)
    channel.resize(y.total - (limit ?? y.total), position)
    settled.current = known ? { y, keys } : undefined
    placed.current = placement
    return off || undefined
  }, placement)
  const windowKey = JSON.stringify([visible, ...tracks.map((t) => [t.pane.id, t.range])])
  useLayoutEffect(() => {
    if (!print)
      config.onWindowChange?.({
        rows: visible,
        columns: Object.fromEntries(tracks.map((t) => [t.pane.id, t.range])),
      })
  }, [windowKey, print])
  const items = useMemo(() => itemCache<R, Column<R>>(narrow), [keys, narrow])
  const surfaces = useMemo(() => new Map<string, Surface>(), [])
  // A layout commit keeps the same props. Reuse the content it can't affect.
  const once = useMemo(() => ownedCache<Content>(), [config, grid.panes, narrow])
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
  if (idle) return <PrintSection config={config} y={y} spans={spans} keys={keys} />
  const sizesOf = (pane: Pane<R>): LaneSizes => ({
    reporter: (i, j = 0) => report.get(cellGroup(pane.id, pane.columns[j].id), keys.list[i]),
  })
  const heightOf = (pane: Pane<R>, i: number) => report.get(laneGroup(pane.id), keys.list[i]).reportHeight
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
        cellOf={(pane, column, i) => items.read(column, pane.id, keys.list[i], rows[i], i, sizesOf(pane).reporter(i, pane.columns.indexOf(column)))}
        once={once}
      />
    )
  }
  registry.claim(id, count)
  const start = registry.offset(id)
  const flow = rowHeight === 'content'
  const { ports, proxies } = project<Column<R>>({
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
    active,
    focusRow,
    side,
    isNarrow: narrow,
    layout: grid.layout,
    bare,
    flow,
    surfaces,
  })
  items.trim(ports, keys.list)
  // Before the first measurement the browser shares the height.
  const grow = typeof height === 'object' && fill && !grid.measured ? (height.grow ?? 1) : undefined
  const outer = (limit ?? y.total) + (unified ? railHeight : 0) + 'px'
  const strips = fitStrips(grid.panes)
  const auto = isAuto(rowHeight)
  // Fit columns and automatic rows read the same natural box.
  function labelTarget(pane: string, column: Column<R>, item: string): Target | undefined {
    const fit = isFit(column.width)
    if (!fit && !auto) return
    return { scope: id, group: cellGroup(pane, column.id), item, axis: fit && auto ? 'both' : fit ? 'x' : 'y', keep: true }
  }
  const fitClass = (column: Column<R>) => (isFit(column.width) ? 'fg-fit ' : '')
  const element = (
    <div
      key="section"
      className={'fg-section fg-' + kind + (flow ? ' fg-flow' : '') + (dividerAfter ? ' fg-divided' : '') + (config.className ? ' ' + config.className : '')}
      ref={root}
      data-unified={unified ? '' : undefined}
      data-joined={joined ? '' : undefined}
      tabIndex={joined ? -1 : undefined}
      data-section={id}
      data-tail={tail ? '' : undefined}
      data-scrollable={scrollable ? '' : undefined}
      {...(bare && config.attrs)}
      style={flow ? undefined : grow === undefined ? { height: outer } : { flex: grow + ' 1 0px', minHeight: (height as any).min ?? 0 }}
    >
      {!bare && (
        <div className="fg-hidden" role="rowgroup">
          {proxies.map((p) => (
            <div role="row" key={p.key} aria-rowindex={start + p.i + 1} aria-owns={p.owns} />
          ))}
        </div>
      )}
      {ports.map(({ t, area, nodes, lists, background }, i) => {
        const pane = t.pane
        const view = views?.[pane.id]
        const sizes = sizesOf(pane)
        const probes = borderProbes<R, Column<R>>(input, pane, classOf)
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
            measure={flow && !i ? { meter, id } : undefined}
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
            {nodes.map(({ kind, i, j, box, attrs, column, key }) => {
              const props = { style: box, ...attrs }
              if (kind === 'header')
                return (
                  <div key={key} className={'fg-cell ' + fitClass(column)} {...props}>
                    {once(column, pane.id + '-' + keys.list[i], () => bare ? label(column, { isNarrow: narrow, row: rows[i], index: i, ...sizes.reporter(i, j) }, view) : (
                      <Inner meter={meter} mode={column.whiteSpace} target={labelTarget(pane.id, column, keys.list[i])}>
                        {label(column, { isNarrow: narrow, row: rows[i], index: i }, view)}
                      </Inner>
                    ))}
                  </div>
                )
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
            {lists.map((list) => (
              <div key={list.key} className="fg-list">
                {list.rows.map((sub) => (
                  <div
                    key={sub.key}
                    className={'fg-subrow ' + rowClass(config.rowClassName, rows, keys, sub.i, sub.span, narrow, list.merged)}
                    data-fg-edge={sub.edge}
                    style={sub.box}
                  >
                    {sub.cells.map(({ i, j, box, attrs, column, key, span }) => {
                      const item = items.read(column, pane.id, keys.list[i], rows[i], i, bare ? sizes.reporter(i, j) : undefined)
                      const cls =
                        typeof column.className === 'function' ? column.className(item) : column.className
                      return (
                        <div
                          key={key}
                          className={'fg-cell ' + (span > 1 ? 'fg-merged ' : '') + fitClass(column) + (cls ?? '')}
                          {...column.attrs?.(item)}
                          style={box}
                          {...attrs}
                        >
                          {once(item, pane.id, () => bare ? content(item, view) : (
                            <Inner meter={meter} mode={column.whiteSpace} target={labelTarget(pane.id, column, keys.list[i])}>
                              {content(item, view)}
                            </Inner>
                          ))}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            ))}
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
            <PaneDivider key={'after-' + pane.id} pane={pane} width={t.divider} className={dividerClass(pane.dividerAfter, id, kind)} />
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

const sameList = (a: string[], b: string[]) => a === b || (a.length === b.length && a.every((k, i) => k === b[i]))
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
