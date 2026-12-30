import { GridFocusContext, KeyboardGridContext, useGridKeyboard, computeRowGeometry, useComputedLanes, findRowAt, type RowAnchor, type GridVirtualizers, ScrollerSyncer, computeShift, type ItemPosition, Virtualizer, syncVirtualizerList, useWindowScrollTracking } from '@fullcalendar/preact/fullgrid/two-axis'
import { Duration, joinClassNames } from '@fullcalendar/preact/public-api'
import {
  useAfterSize,
  EventStore,
  getIsHeightAuto,
  getFooterScrollbarSticky,
  getTableHeaderSticky,
  Hit,
  InitialScroll,
  RefMap,
  Ruler,
  Scroller,
  ScrollerInterface,
  setRef,
  FooterScrollbar,
  ViewContainer,
  generateClassName,
  computeViewBorderless,
  useHitTarget,
  useLatest,
  useMeasuredState,
  useViewContext,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { ResourceTimelineLayoutProps } from './resource-timeline-layout-props'
import { memo, useRef, useState, type Ref, type RefObject } from 'react'
import { getTimelineSlotEl } from '../../timeline/components/timeline-slot-el'
import { TimelineHeaderCellData, TimelineSlot, isNowInTimelineRange } from '../../timeline/timeline-date-profile'
import { TimelineHeaderRow } from '../../timeline/components/TimelineHeaderRow'
import { TimelineBg } from '../../timeline/components/TimelineBg'
import { TimelineNowIndicator } from '../../timeline/components/TimelineNowIndicator'
import { TimelineSlats } from '../../timeline/components/TimelineSlats'
import { computeTimelineHitData } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { DimConfig } from '../col-positioning'
import {
  isResourceRow,
  type GroupCell,
  type GroupRow,
  type ResourceRow,
  type Row,
} from '../rows'
import { GroupLane } from './lane/GroupLane'
import { ResourceLane, computeResourceLane, createResourceLaneCache } from './lane/ResourceLane'
import { ResizableTwoCol } from './ResizableTwoCol'
import { BodySection } from './spreadsheet/BodySection'
import { HeaderCells } from './spreadsheet/HeaderCells'
import { HeaderCell } from './spreadsheet/HeaderCell'
import {
  type ResourceTimelineGeometry,
  type ResourceTimelineSyncers,
  useResourceTimelineScroll,
} from './useResourceTimelineScroll'
import { AriaProxyRows, buildAriaBodyRows, buildAriaCellAttrs } from './aria'
import { computeResourceTimelineHeaderHeight } from '../header-height'
import { computePaneFill } from '../pane-fill'

interface ResourceTimelineLayoutNormalProps extends ResourceTimelineLayoutProps {
  labelId: string | undefined
  labelStr: string | undefined

  fallbackBusinessHours: EventStore

  slotLiquid: boolean
  spreadsheetCanvasWidth: number | undefined

  spreadsheetClientWidthRef?: Ref<number>
  timeClientWidthRef: Ref<number>
  slotInnerWidthRef: Ref<number>

  // handlers
  onColResize?: (colIndex: number, newWidth: number) => void

  // resource area
  initialSpreadsheetWidthConfig: DimConfig
  spreadsheetResizedWidthConfigRef?: Ref<DimConfig>

  // scroll, owned by the view, because print replaces this layout
  timeScroll: InitialScroll<Duration>
  timeScrollerRef: Ref<ScrollerInterface | null> // the time syncer, for timeScroll
  maxHScroll: number | undefined // with the estimated slot width until measured, as the slot virtualizer
  entityScrollRef: RefObject<RowAnchor> // the resource the body is scrolled to. mutated in place
}

export type { RowAnchor as EntityScroll } from '@fullcalendar/preact/fullgrid/two-axis'


/*
The ResourceTimeline layout: a spreadsheet and a time area side by side, each with header, body and
footer scrollers, rows virtualized. Composes:
- useScrollerSyncers-like effects for its three syncers (below)
- useWindowScrollTracking, for height:auto
- useResourceTimelineScroll, the time and entity (resource) scroll, with the scroll slack
- the Virtualizer render-time caches (rows, slots, group columns, header rows)
See planning/phase-7-resource-timeline-plan.md
*/
export const ResourceTimelineLayoutNormal = memo(function ResourceTimelineLayoutNormal(props: ResourceTimelineLayoutNormalProps) {
  const context = useViewContext()

  // true until unmount: children report sizes from their layout effects, which run before this one's
  const isActiveRef = useRef(true)
  const [, setRenderCount] = useState(0)
  const [rerender] = useState(() => () => {
    if (isActiveRef.current) {
      setRenderCount(incrementCounter)
    }
  })

  // first of this component's effects, so a remount (a shown <Activity>) re-enables re-rendering
  // before the others run, like the window tracking, which re-renders when it updates the virtualizers
  useIsomorphicLayoutEffect(() => {
    isActiveRef.current = true

    return () => {
      isActiveRef.current = false
    }
  }, [])

  // the latest render's context, for the stable handlers. assigned during render, because children
  // report sizes from their commits, before any effect of this component could update a ref
  const contextRef = useRef(context)
  contextRef.current = context

  // measurements
  // (useMeasuredState: see it for why null and repeats are ignored)
  const [spreadsheetBottomScrollbarWidth, setSpreadsheetBottomScrollbarWidth] = useMeasuredState()
  const [timeTotalWidth, setTimeTotalWidth] = useMeasuredState()
  const [timeClientHeight, setTimeClientHeight] = useMeasuredState()
  // its own, not the view's: a new layout (after print) renders on its first measurement, and doesn't
  // size the scrollbar filler from the old one's
  const [timeClientWidth, setTimeClientWidth] = useMeasuredState()
  const [timeBottomScrollbarWidth, setTimeBottomScrollbarWidth] = useMeasuredState()

  // refs
  const bodyElRef = useRef<HTMLDivElement | null>(null)
  const spreadsheetHeaderScrollerRef = useRef<Scroller | null>(null)
  const spreadsheetBodyScrollerRef = useRef<Scroller | null>(null)
  const spreadsheetFooterScrollerRef = useRef<Scroller | null>(null)
  const timeHeaderScrollerRef = useRef<Scroller | null>(null)
  const timeBodyScrollerRef = useRef<Scroller | null>(null)
  const timeFooterScrollerRef = useRef<Scroller | null>(null)

  // the latest render's geometry, for the handlers and the virtualizers. see ResourceTimelineGeometry
  const geometryRef = useRef<ResourceTimelineGeometry>({
    props,
    rowModel: props.rowModel,
    heights: [],
    tops: [],
    maxVScroll: undefined,
    headerHeight: undefined,
  })
  geometryRef.current = { ...geometryRef.current, props }

  // virtualizers
  const [virtualizerKit] = useState(() => {
    const getSlotWidth = () => geometryRef.current.props.slotWidth ?? ESTIMATED_SLOT_WIDTH
    const virtualizers: GridVirtualizers = {
      row: new Virtualizer<Row>(
        (row) => row.key,
        (_key, index) => geometryRef.current.tops[index],
        (_key, index) => geometryRef.current.heights[index],
        rerender,
      ),
      slot: new Virtualizer<TimelineSlot>(
        (slot) => slot.key,
        (_key, index) => index * getSlotWidth(),
        getSlotWidth,
        rerender,
        /* overscan = */ 3,
      ),
      groupCols: [],
      headers: [],
    }
    const setVirtualizerViewportSize = (height: number) => {
      virtualizers.row.handleViewportSize(height)

      for (const groupColVirtualizer of virtualizers.groupCols) {
        groupColVirtualizer.handleViewportSize(height)
      }
    }
    return { virtualizers, setVirtualizerViewportSize }
  })
  const { virtualizers, setVirtualizerViewportSize } = virtualizerKit

  // the three syncers, created first on each mount, so the scroll finds them
  const [syncers] = useState<ResourceTimelineSyncers>(() => ({ main: null, body: null, spreadsheet: null }))
  useIsomorphicLayoutEffect(() => {
    syncers.main = new ScrollerSyncer(true) // horizontal=true
    syncers.body = new ScrollerSyncer() // horizontal=false
    syncers.spreadsheet = new ScrollerSyncer(true) // horizontal=true
    setRef(props.timeScrollerRef, syncers.main)

    return () => {
      setRef(props.timeScrollerRef, null)
      syncers.main.destroy()
      syncers.body.destroy()
      syncers.spreadsheet.destroy()
    }
  }, [])
  useIsomorphicLayoutEffect(() => { // every commit
    syncers.main.handleChildren([
      timeHeaderScrollerRef.current,
      timeBodyScrollerRef.current,
      timeFooterScrollerRef.current,
    ])
    syncers.body.handleChildren([
      spreadsheetBodyScrollerRef.current,
      timeBodyScrollerRef.current,
    ])
    syncers.spreadsheet.handleChildren([
      spreadsheetHeaderScrollerRef.current,
      spreadsheetBodyScrollerRef.current,
      spreadsheetFooterScrollerRef.current,
    ])
  })

  const windowTracker = useWindowScrollTracking(
    getIsHeightAuto(context.options),
    bodyElRef,
    (entityScroll) => scroll.handleAnyRowScroll(entityScroll), // `scroll` is defined below
    setVirtualizerViewportSize,
  )

  const { scroll, forcedTimeScroll } = useResourceTimelineScroll({
    geometryRef,
    syncers,
    virtualizers,
    windowTracker,
    rerender,
    timeScroll: props.timeScroll,
    entityScroll: props.entityScrollRef.current,
    context,
  })

  // sizing
  const propsRef = useLatest(props)
  const [handlers] = useState(() => ({
    handleSpreadsheetClientWidth(spreadsheetClientWidth: number) {
      if (isActiveRef.current) {
        setRef(propsRef.current.spreadsheetClientWidthRef, spreadsheetClientWidth)
      }
    },
    handleTimeTotalWidth(timeTotalWidth: number) {
      if (isActiveRef.current) {
        setTimeTotalWidth(timeTotalWidth)
      }
    },
    handleTimeClientWidth(timeClientWidth: number) {
      if (isActiveRef.current) {
        setRef(propsRef.current.timeClientWidthRef, timeClientWidth)
        setTimeClientWidth(timeClientWidth)

        virtualizers.slot.handleViewportSize(timeClientWidth)
        for (const timeHeaderVirtualizer of virtualizers.headers) {
          timeHeaderVirtualizer.handleViewportSize(timeClientWidth)
          // TODO: what about difference in scrollbar width?
        }
      }
    },
    handleTimeClientHeight(timeClientHeight: number) {
      if (isActiveRef.current) {
        setTimeClientHeight(timeClientHeight)

        if (!getIsHeightAuto(contextRef.current.options)) {
          setVirtualizerViewportSize(timeClientHeight)
        }
      }
    },
    handleTimeBottomScrollbarWidth(timeBottomScrollbarWidth: number) {
      if (isActiveRef.current) {
        setTimeBottomScrollbarWidth(timeBottomScrollbarWidth)
      }
    },
  }))

  // Re-render only when the combined header height changes. A shown Activity can re-report
  // all its heights even when the header is the same size.
  const scheduleHeaderHeights = useAfterSize(() => {
    const headerHeight = computeResourceTimelineHeaderHeight(
      dataGridHeaderRowInnerHeightMap.current,
      timelineHeaderRowInnerHeightMap.current,
      Boolean(props.superHeaderRendering),
      props.tDateProfile.cellRows.length,
    )
    if (headerHeight !== geometryRef.current.headerHeight) {
      rerender()
    }
  })
  const [timelineHeaderRowInnerHeightMap] = useState(() => new RefMap<number, number>(scheduleHeaderHeights))
  const [dataGridHeaderRowInnerHeightMap] = useState(() => new RefMap<boolean, number>(scheduleHeaderHeights))
  const { laneBorders } = scroll
  const { labelHeights: dataGridEntityInnerHeightMap, laneHeights: timeEntityInnerHeightMap } = scroll

  // hits
  useHitTarget(bodyElRef, {
    prepareHits: scroll.prepareHits,
    queryHit(isRtl, positionLeft, positionTop): Hit | null {
      const { rowModel, heights, tops } = geometryRef.current
      const { dateProfile, tDateProfile, timeCanvasWidth } = props
      const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH
      const { dateEnv } = context
      const rowIndex = findRowAt(heights, tops, positionTop, rowModel.rows, laneBorders.current)
      const row = rowModel.rows[rowIndex] // none when below every row

      if (row && isResourceRow(row)) { // not a group's header row
        const top = tops[rowIndex]
        const hitData = computeTimelineHitData(positionLeft, timeCanvasWidth, slotWidth, isRtl, tDateProfile, dateEnv, context.dateProfileGenerator)

        if (!hitData) { // in the dead tail of a DST-truncated slot
          return null
        }

        return {
          dateProfile,
          dateSpan: {
            ...hitData.dateSpan,
            resourceId: row.entity.id,
          },
          rect: {
            ...hitData.rect,
            top,
            bottom: top + heights[rowIndex] - (laneBorders.current.get(row.key) ?? 0),
          },
          getDayEl: () => getTimelineSlotEl(bodyElRef.current, hitData.slatIndex),
        }
      }

      return null
    },
  })

  let { dateProfile, rowModel } = props
  let { options } = context
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)

  /* date */

  const { tDateProfile } = props
  let { cellRows } = tDateProfile

  /* table settings */

  let allowVerticalScrolling = !getIsHeightAuto(options)
  let tableHeaderSticky = getTableHeaderSticky(options)
  let footerScrollbarSticky = getFooterScrollbarSticky(options)

  const { colSpecs, groupColCnt, superHeaderRendering } = props

  /* table hierarchy */

  const { rows, groupCols, totalCnt, hasNesting } = rowModel
  const managed = Boolean(options._gridKeyboard)
  const keyboard = useGridKeyboard(managed)

  const superHeaderRowSpan = superHeaderRendering ? 1 : 0
  const totalHeaderRowSpan = superHeaderRowSpan + 1

  /* table display */

  // the virtualizer lists follow the group columns and header rows (render-time caches, like the
  // virtualizers themselves)
  virtualizers.groupCols = syncVirtualizerList(
    virtualizers.groupCols,
    groupCols.length,
    // a group column's cell is where its rows are
    () => new Virtualizer<GroupCell>(
      (cell) => cell.key,
      (_key, _index, cell) => geometryRef.current.tops[cell.start],
      (_key, _index, cell) => {
        const { heights, tops } = geometryRef.current

        return tops[cell.end - 1] + heights[cell.end - 1] - tops[cell.start]
      },
      rerender,
    ),
    // a column that appears later starts where the rows are, without waiting for a resize or scroll
    (groupColVirtualizer) => {
      groupColVirtualizer.viewportSize = virtualizers.row.viewportSize
      groupColVirtualizer.scroll = virtualizers.row.scroll
    },
  )
  virtualizers.headers = syncVirtualizerList(
    virtualizers.headers,
    cellRows.length,
    () => new Virtualizer<TimelineHeaderCellData>(
      (cell) => cell.key,
      (_key, _index, cell) => cell.slotStart * (geometryRef.current.props.slotWidth ?? ESTIMATED_SLOT_WIDTH),
      (key, index, cell) => cell.colspan * (geometryRef.current.props.slotWidth ?? ESTIMATED_SLOT_WIDTH),
      rerender,
    ),
    (header) => {
      header.viewportSize = virtualizers.slot.viewportSize
      header.scroll = virtualizers.slot.scroll
    },
  )
  const { groupCols: groupColVirtualizers, headers: timeHeaderVirtualizers } = virtualizers

  // Expansion-filtered rows, including those outside the virtualized viewport.
  // `totalCnt` also includes collapsed descendants; `rowPositions` below is the mounted subset.
  const displayedRowCnt = rows.length

  /* table positions */

  // does not include bottom border between header and body
  const headerHeight = computeResourceTimelineHeaderHeight(
    dataGridHeaderRowInnerHeightMap.current,
    timelineHeaderRowInnerHeightMap.current,
    Boolean(superHeaderRendering),
    tDateProfile.cellRows.length,
  )
  geometryRef.current = { ...geometryRef.current, headerHeight }

  let endScrollbarWidth = (timeTotalWidth != null && timeClientWidth != null)
    ? timeTotalWidth - timeClientWidth
    : undefined

  const virtualizationDisabled = !options.virtualization
  const slotDatePositions = virtualizers.slot.computePositions(props.tDateProfile.slots, virtualizationDisabled, forcedTimeScroll)
  const slotDateShift = computeShift(slotDatePositions)

  const lanes = useComputedLanes(
    createResourceLaneCache,
    (row: ResourceRow, cache) => {
      const resource = row.entity
      return computeResourceLane(
        cache,
        { ...props.splitProps[resource.id], businessHours: resource.businessHours || props.fallbackBusinessHours },
        context, dateProfile, tDateProfile, props.slotWidth, slotDateShift?.[0], slotDateShift?.[1],
      )
    },
    rerender,
  )
  scroll.sizeLanes(rows, row => isResourceRow(row) && lanes.measure(row))
  scroll.updateEstimatedRowHeight()

  // totalBodyHeight is the height WITHIN the scrollers
  const [heights, tops, totalBodyHeight] = computeRowGeometry(
    rowModel,
    scroll.getRowHeight,
    /* minTotal = */ (allowVerticalScrolling && options.expandRows)
      ? timeClientHeight
      : undefined,
    scroll.scrollSlack,
    isResourceRow,
  )
  const prevMaxVScroll = geometryRef.current.maxVScroll
  geometryRef.current = { ...geometryRef.current, rowModel, heights, tops }

  /* virtualize */


  // ensure in-range items are computed with most recent scroll, even tho maybe not applied yet
  // (with the previous render's maxVScroll, as the class did)
  const forcedEntityScroll = scroll.computeRowScroll({ rowModel, heights, tops, maxVScroll: prevMaxVScroll })

  const rowPositions = virtualizers.row.computePositions(rows, virtualizationDisabled, forcedEntityScroll)

  // Keep render loops component-type-specific for future row recycling.
  const groupRowPositions: ItemPosition<GroupRow>[] = []
  const resourceRowPositions: ItemPosition<ResourceRow>[] = []

  for (const rowPosition of rowPositions) {
    if (isResourceRow(rowPosition.item)) {
      resourceRowPositions.push(rowPosition as ItemPosition<ResourceRow>)
    } else {
      groupRowPositions.push(rowPosition as ItemPosition<GroupRow>)
    }
  }

  const groupColPositions = groupColVirtualizers.map((groupColVirtualizer, i) => {
    return groupColVirtualizer.computePositions(groupCols[i], virtualizationDisabled, forcedEntityScroll)
  })

  // Scope deterministic row/column cell IDs to this calendar instance.
  const cellIdPrefix = `${context.baseId}rt`
  const ariaBodyRows = buildAriaBodyRows(
    rows,
    groupColPositions,
    rowPositions,
    groupColCnt,
    colSpecs.length,
  )

  // Only paint vertical fills/lines that are in view
  // Big performance impact for very tall virtualized lists
  // NOTE: could be zero rows and groups!
  const [
    yFillTop,
    yFillBottom,
    yFillHeight,
    maxVScroll,
    spreadsheetBottomFiller,
    timelineBottomFiller,
    spreadsheetNeedsBottomFiller,
    timelineNeedsBottomFiller,
  ] = computePaneFill(
    allowVerticalScrolling,
    options.expandRows,
    computeShift(rowPositions),
    totalBodyHeight,
    timeClientHeight,
    spreadsheetBottomScrollbarWidth,
    timeBottomScrollbarWidth,
  )
  geometryRef.current = { ...geometryRef.current, maxVScroll }

  /* */

  const { timeCanvasWidth } = props
  const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH

  const { spreadsheetColWidths, spreadsheetCanvasWidth } = props

  /* event display */

  const { bgSlicedProps } = props

  /* business hour display */

  const { hasResourceBusinessHours } = props

  const enableNowIndicator = // TODO: DRY
    options.nowIndicator &&
    isNowInTimelineRange(props.nowDate, props.tDateProfile)

  const grid = (
    <ViewContainer
      elRef={keyboard.root}
      attrs={{
        ...keyboard.attrs,
        role: managed ? (hasNesting ? 'treegrid' : 'grid') : 'table',
        'aria-rowcount': totalHeaderRowSpan + totalCnt,
        'aria-colcount': colSpecs.length + 1,
        'aria-label': props.labelStr,
        'aria-labelledby': props.labelId,
      }}
      className={joinClassNames(
        props.className,
        generateClassName(options.tableClass, {
          borderlessX,
          borderlessTop,
          borderlessBottom,
          multiMonthColumns: 0,
        }),
        classNames.flexCol,
      )}
    >
      <AriaProxyRows
        cellIdPrefix={cellIdPrefix}
        bodyRows={ariaBodyRows}
        resourceColCnt={colSpecs.length}
        superHeaderRowSpan={superHeaderRowSpan}
        hasNesting={managed && hasNesting}
      />
      <ResizableTwoCol
        initialStartWidthConfig={props.initialSpreadsheetWidthConfig}
        resizedWidthConfigRef={props.spreadsheetResizedWidthConfigRef}
        className={allowVerticalScrolling ? classNames.liquid : ''}

        /* spreadsheet
        --------------------------------------------------------------------------------- */

        startClassName={joinClassNames(classNames.flexCol, classNames.isolate)}
        startContent={
          <>

            {/* spreadsheet HEADER
            ---------------------------------------------------------------------------- */}
            <div
              role="presentation"
              className={joinClassNames(
                generateClassName(options.tableHeaderClass, {
                  isSticky: tableHeaderSticky,
                  borderlessX,
                  borderlessTop,
                  borderlessBottom,
                  multiMonthColumns: 0,
                }),
                classNames.flexCol,
                tableHeaderSticky && classNames.tableHeaderSticky,
                classNames.z1,
              )}
            >
              <div
                className={joinClassNames(
                  classNames.flexCol,
                  classNames.contentBox,
                )}
                style={{
                  height: headerHeight,
                }}
              >
                {Boolean(superHeaderRendering) && (
                  <div
                    role="presentation"
                    className={joinClassNames(
                      options.resourceHeaderRowClass,
                      classNames.flexRow,
                      classNames.grow,
                      classNames.borderlessX,
                      classNames.borderlessTop,
                    )}
                  >
                    <HeaderCell
                      cellIdPrefix={cellIdPrefix}
                      cellRowIndex={1}
                      cellColIndex={0}
                      renderHooks={superHeaderRendering}
                      indent={hasNesting && !groupColCnt /* group-cols are leftmost, making expander alignment irrelevant */}
                      innerHeightRef={dataGridHeaderRowInnerHeightMap.createRef(true)}
                      colSpan={colSpecs.length}
                      indentWidth={props.indentWidth}
                    />
                  </div>
                )}
                <Scroller passive
                  horizontal
                  hideScrollbars
                  className={joinClassNames(classNames.flexCol, classNames.grow)}
                  ref={spreadsheetHeaderScrollerRef}
                >
                  <div
                    className={joinClassNames(classNames.flexCol, classNames.grow)}
                    style={{ minWidth: spreadsheetCanvasWidth }}
                  >
                    <div
                      role="presentation"
                      className={joinClassNames(
                        options.resourceHeaderRowClass,
                        classNames.flexRow,
                        classNames.grow,
                        classNames.borderless,
                      )}
                    >
                      <HeaderCells
                        colSpecs={colSpecs}
                        colWidths={spreadsheetColWidths}
                        indent={hasNesting}
                        indentWidth={props.indentWidth}
                        rowIndex={superHeaderRowSpan}
                        cellIdPrefix={cellIdPrefix}

                        // refs
                        innerHeightRef={dataGridHeaderRowInnerHeightMap.createRef(false)}
                        onColResize={props.onColResize}
                      />
                    </div>
                  </div>
                </Scroller>
              </div>
              <div
                className={generateClassName(options.slotHeaderDividerClass, {
                  inTableHeader: true,
                  options: { dayMinWidth: options.dayMinWidth },
                })}
              />
            </div>

            {/* spreadsheet BODY
            ---------------------------------------------------------------------------- */}
            <Scroller
              vertical={allowVerticalScrolling}
              horizontal
              hideScrollbars
              className={joinClassNames(
                generateClassName(options.tableBodyClass, {
                  borderlessX,
                  borderlessTop,
                  borderlessBottom,
                  multiMonthColumns: 0,
                }),
                classNames.flexCol,
                classNames.rel, // for Ruler.fillStart
                allowVerticalScrolling && classNames.liquid,
                classNames.z0,
              )}
              ref={spreadsheetBodyScrollerRef}
              clientWidthRef={handlers.handleSpreadsheetClientWidth}
            >
              <BodySection
                cellIdPrefix={cellIdPrefix}
                hasNesting={hasNesting}
                inTreeGrid={managed}
                groupRowPositions={groupRowPositions}
                resourceRowPositions={resourceRowPositions}
                groupColPositions={groupColPositions}
                displayedRowCnt={displayedRowCnt}
                colWidths={spreadsheetColWidths}
                colSpecs={colSpecs}
                rowInnerHeightRefMap={dataGridEntityInnerHeightMap}
                headerRowSpan={totalHeaderRowSpan}
                indentWidth={props.indentWidth}
                canvasWidth={spreadsheetCanvasWidth}
                canvasHeight={totalBodyHeight}
              />
              {spreadsheetNeedsBottomFiller && (
                <div
                  className={joinClassNames(
                    generateClassName(options.fillerClass, { inTableHeader: false }),
                    classNames.borderlessX,
                    classNames.borderlessBottom,
                  )}
                  style={{ minHeight: spreadsheetBottomFiller }}
                />
              )}
            </Scroller>

            {/* spreadsheet FOOTER scrollbar
            ----------------------------------------------------------------------------
            Not just for footerScrollbarSticky:true,
            also just for normal horizontal scrolling,
            because we need to hide the vertical scrollbar, but can't solely show the horizontal one
            */}
            <FooterScrollbar
              isSticky={footerScrollbarSticky}
              canvasWidth={spreadsheetCanvasWidth}
              scrollerRef={spreadsheetFooterScrollerRef}
              scrollbarWidthRef={setSpreadsheetBottomScrollbarWidth}
            />
          </>
        }

        /* time-area (TODO: try to make this DRY-er with TimelineView???)
        --------------------------------------------------------------------------------- */

        endClassName={joinClassNames(classNames.flexCol, classNames.isolate)}
        endContent={
          <>

            {/* time-area HEADER
            ---------------------------------------------------------------------------- */}
            <div
              className={joinClassNames(
                generateClassName(options.tableHeaderClass, {
                  isSticky: tableHeaderSticky,
                  borderlessX,
                  borderlessTop,
                  borderlessBottom,
                  multiMonthColumns: 0,
                }),
                classNames.flexCol,
                tableHeaderSticky && classNames.tableHeaderSticky,
                classNames.z1,
              )}
            >
              <Scroller passive
                ref={timeHeaderScrollerRef}
                horizontal
                hideScrollbars
                className={joinClassNames(
                  classNames.flexRow,
                  classNames.contentBox,
                )}
                style={{
                  height: headerHeight,
                }}
              >
                {/* for screen reader users. zero-height */}
                <div role="presentation">
                  <div
                    {...buildAriaCellAttrs({
                      cellIdPrefix,
                      cellRowIndex: 1,
                      cellColIndex: colSpecs.length,
                    })}
                    role="columnheader"
                    aria-rowspan={totalHeaderRowSpan}
                    className={classNames.srOnly}
                  >
                    {options.eventsHint}
                  </div>
                </div>

                {/* for sighted users */}
                <div // the canvas
                  aria-hidden
                  className={joinClassNames( // TODO: DRY
                    classNames.rel, // origin for now-indicator
                    classNames.flexCol,
                    timeCanvasWidth == null && classNames.liquid,

                    // slotLiquid:true implies that slots are expanding bigger than their min,
                    // and that there are NOT any horizontal scrollbars. if so, then no worries
                    // about sticky-event-titles. if so, we're able to apply cropping to prevent
                    // event hover-resizers and whatnot from bleeding out of the canvas and causing
                    // horizontal scrollbars when there normally wouldn't be any
                    props.slotLiquid && classNames.crop,
                  )}
                  style={{ minWidth: timeCanvasWidth }}
                >
                  {cellRows.map((cells, rowIndex) => {
                    const rowLevel = cellRows.length - rowIndex - 1

                    const headerCellPositions = timeHeaderVirtualizers[rowIndex].computePositions(cells, virtualizationDisabled, forcedTimeScroll)
                    const shift = computeShift(headerCellPositions)

                    return (
                      <TimelineHeaderRow
                        key={rowLevel}
                        className={joinClassNames(classNames.rel, classNames.grow)}
                        dateProfile={props.dateProfile}
                        tDateProfile={tDateProfile}
                        nowDate={props.nowDate}
                        nowMs={props.nowMs}
                        todayRange={props.todayRange}
                        rowLevel={rowLevel}
                        cells={cells}
                        slotWidth={slotWidth}
                        innerWidthRef={rowLevel === 0 ? props.slotInnerWidthRef : undefined}
                        innerHeightRef={timelineHeaderRowInnerHeightMap.createRef(rowLevel)}
                        insetInlineStart={shift && shift[0]}
                        width={shift ? (shift[1] - shift[0]) : undefined}
                        cellStartIndex={shift && shift[2]}
                        cellCount={headerCellPositions.length}
                      />
                    )
                  })}
                  {enableNowIndicator && (
                    // TODO: make this positioned WITHIN padding
                    <TimelineNowIndicator
                      header
                      tDateProfile={tDateProfile}
                      nowMs={props.nowMs}
                      slotWidth={slotWidth}
                    />
                  )}
                </div>

                {Boolean(endScrollbarWidth) && (
                  <div
                    className={joinClassNames(
                      generateClassName(options.fillerClass, { inTableHeader: true }),
                      classNames.borderlessY,
                      classNames.borderlessEnd,
                    )}
                    style={{ minWidth: endScrollbarWidth }}
                  />
                )}
              </Scroller>
              <div
                className={generateClassName(options.slotHeaderDividerClass, {
                  inTableHeader: false,
                  options: { dayMinWidth: options.dayMinWidth },
                })}
              />
            </div>

            {/* time-area BODY (w/ events)
            ---------------------------------------------------------------------------- */}
            <Scroller
              vertical={
                allowVerticalScrolling &&
                // infer whether scrolling would happen. prevents clientHeight thrashing due to horizontal scrollbars
                (totalBodyHeight != null && timeClientHeight != null && totalBodyHeight > timeClientHeight)
              }
              horizontal
              hideScrollbars={footerScrollbarSticky /* FYI, this view is never print */}
              className={joinClassNames(
                generateClassName(options.tableBodyClass, {
                  borderlessX,
                  borderlessTop,
                  borderlessBottom,
                  multiMonthColumns: 0,
                }),
                classNames.flexCol,
                classNames.rel, // for Ruler.fillStart
                allowVerticalScrolling && classNames.liquid,
                classNames.z0,
              )}
              ref={timeBodyScrollerRef}
              clientWidthRef={handlers.handleTimeClientWidth}
              clientHeightRef={
                allowVerticalScrolling
                  ? handlers.handleTimeClientHeight
                  : undefined // for when height:auto, which will have dynamic height and needlessly fire ResizeObserver
              }
              bottomScrollbarWidthRef={
                allowVerticalScrolling
                  ? handlers.handleTimeBottomScrollbarWidth
                  : undefined // for when height:auto, which will have dynamic height and needlessly fire ResizeObserver
              }
            >
              <div // canvas that expands to height of scroller (at least)
                className={joinClassNames(
                  classNames.rel, // origin for canvas?
                  classNames.grow,
                  classNames.flexCol,

                  // slotLiquid:true implies that slots are expanding bigger than their min,
                  // and that there are NOT any horizontal scrollbars. if so, then no worries
                  // about sticky-event-titles. if so, we're able to apply cropping to prevent
                  // event hover-resizers and whatnot from bleeding out of the canvas and causing
                  // horizontal scrollbars when there normally wouldn't be any
                  props.slotLiquid && classNames.crop,
                )}
                style={{
                  minWidth: timeCanvasWidth,
                  minHeight: totalBodyHeight,
                }}
                ref={bodyElRef}
              >
                <div
                  // roving-origin for anything that fills y-axis,
                  // like slots or non-resource bg events
                  // is ZERO-width, but has defined top/bottom
                  className={classNames.abs}
                  style={{
                    top: yFillTop,
                    height: yFillHeight,
                    bottom: yFillHeight == null ? 0 : undefined,
                    insetInlineStart: slotDateShift?.[0],
                  }}
                >
                  <TimelineSlats
                    dateProfile={dateProfile}
                    tDateProfile={tDateProfile}
                    nowDate={props.nowDate}
                    nowMs={props.nowMs}
                    todayRange={props.todayRange}
                    slatStartIndex={slotDateShift?.[2]}
                    slatCount={slotDatePositions.length}
                    slotWidth={slotWidth}
                  />
                  <TimelineBg
                    tDateProfile={tDateProfile}
                    nowMs={props.nowMs}
                    todayRange={props.todayRange}

                    // content
                    bgEventSegs={bgSlicedProps.bgEventSegs}
                    businessHourSegs={hasResourceBusinessHours ? null : bgSlicedProps.businessHourSegs}
                    dateSelectionSegs={bgSlicedProps.dateSelectionSegs}
                    eventResizeSegs={(bgSlicedProps.eventResize ? bgSlicedProps.eventResize.segs : null)}

                    // dimensions
                    slotWidth={props.slotWidth}

                    // virtualization
                    clipStart={slotDateShift?.[0]}
                    clipEnd={slotDateShift?.[1]}
                  />
                  {enableNowIndicator && (
                    <TimelineNowIndicator
                      tDateProfile={tDateProfile}
                      nowMs={props.nowMs}
                      slotWidth={slotWidth}
                      clipStart={slotDateShift?.[0]}
                    />
                  )}
                </div>
                <div
                  // roving-origin for all types of resource(-group)-rows
                  // is ZERO-height, always fixed to top, but has definet x-coordinate and width
                  role="presentation"
                  className={classNames.abs}
                  style={{
                    top: 0,
                    insetInlineStart: slotDateShift?.[0],
                    width: slotDateShift ? (slotDateShift[1] - slotDateShift[0]) : undefined,
                  }}
                >
                  {groupRowPositions.map((rowPosition) => {
                    const group = rowPosition.item.entity
                    const groupKey = rowPosition.key

                    return (
                      <div
                        key={groupKey}
                        role="presentation"
                        className={joinClassNames(
                          classNames.fillX,
                          classNames.flexRow,
                        )}
                        style={{
                          top: rowPosition.start,
                        }}
                      >
                        <GroupLane
                          cellIdPrefix={cellIdPrefix}
                          inTreeGrid={managed}
                          cellRowIndex={1 + totalHeaderRowSpan + rowPosition.item.index}
                          cellColIndex={colSpecs.length}
                          group={group}
                          borderBottom={rowPosition.index < displayedRowCnt - 1}
                          borderRef={laneBorders.createRef(groupKey)}
                          innerHeightRef={timeEntityInnerHeightMap.createRef(groupKey)}
                          height={rowPosition.size}
                        />
                      </div>
                    )
                  })}

                  {resourceRowPositions.map((rowPosition) => {
                    const resource = rowPosition.item.entity

                    return (
                      <ResourceLane
                        borderRef={laneBorders.createRef(rowPosition.key)}
                        computed={lanes.render(rowPosition.item)}
                        key={rowPosition.key}
                        role="presentation"
                        cellIdPrefix={cellIdPrefix}
                        inTreeGrid={managed}
                        cellRowIndex={1 + totalHeaderRowSpan + rowPosition.item.index}
                        cellColIndex={colSpecs.length}
                        className={classNames.fillX}
                        resource={resource}
                        dateProfile={dateProfile}
                        tDateProfile={tDateProfile}
                        nowMs={props.nowMs}
                        todayRange={props.todayRange}
                        borderBottom={rowPosition.index < displayedRowCnt - 1}

                        // dimensions
                        slotWidth={props.slotWidth}

                        // position
                        top={rowPosition.start}
                        height={rowPosition.size}

                        // virtualization
                        clipStart={slotDateShift?.[0]}
                        clipEnd={slotDateShift?.[1]}
                      />
                    )
                  })}
                </div>
                {timelineNeedsBottomFiller && (
                  <div
                    className={joinClassNames(
                      generateClassName(options.fillerClass, { inTableHeader: false }),
                      classNames.borderlessX,
                      classNames.borderlessBottom,
                      classNames.fillX,
                    )}
                    style={{
                      top: yFillBottom,
                      minHeight: timelineBottomFiller,
                    }}
                  />
                )}
              </div>
            </Scroller>

            {/* time-area FOOTER
            ---------------------------------------------------------------------------- */}
            {Boolean(footerScrollbarSticky) && (
              <FooterScrollbar
                isSticky
                canvasWidth={timeCanvasWidth}
                scrollbarWidthRef={handlers.handleTimeBottomScrollbarWidth}
                scrollerRef={timeFooterScrollerRef}
              />
            )}

            <Ruler widthRef={handlers.handleTimeTotalWidth} />
          </>
        }
      />
    </ViewContainer>
  )

  return (
    <KeyboardGridContext.Provider value={managed}>
      <GridFocusContext.Provider value={joinClassNames(options.gridFocusClass)}>
        {grid}
      </GridFocusContext.Provider>
    </KeyboardGridContext.Provider>
  )
})

function incrementCounter(n: number): number {
  return n + 1
}
