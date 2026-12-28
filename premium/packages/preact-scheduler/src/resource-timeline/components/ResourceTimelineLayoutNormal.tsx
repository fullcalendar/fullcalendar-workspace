import { Duration, joinClassNames } from '@fullcalendar/preact/public-api'
import {
  afterSize,
  EventStore,
  getIsHeightAuto,
  getFooterScrollbarSticky,
  getTableHeaderSticky,
  Hit,
  InitialScroll,
  RefMap,
  ScrollerInterface,
  setRef,
  ViewContainer,
  generateClassName,
  computeViewBorderless,
  computeElIsRtl,
  createGridScroller,
  Grid,
  type GridHandle,
  type GridLayout,
  type GridPane,
  type GridSurface as Surface,
  type PointerDragEvent,
  useHitTarget,
  useLatest,
  useMeasuredState,
  useViewContext,
  useIsomorphicLayoutEffect,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { ResourceTimelineLayoutProps } from './resource-timeline-layout-props'
import { memo, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import { getTimelineSlotEl } from '../../timeline/components/timeline-slot-el'
import { TimelineHeaderCellData, TimelineSlot, isNowInTimelineRange } from '../../timeline/timeline-date-profile'
import { TimelineHeaderRow } from '../../timeline/components/TimelineHeaderRow'
import { TimelineBg } from '../../timeline/components/TimelineBg'
import { TimelineNowIndicatorArrow } from '../../timeline/components/TimelineNowIndicatorArrow'
import { TimelineNowIndicatorLine } from '../../timeline/components/TimelineNowIndicatorLine'
import { TimelineSlats } from '../../timeline/components/TimelineSlats'
import { computeTimelineHitData } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { DimConfig, resizeDimConfig, toGridBasis, type SiblingDimConfig } from '../col-positioning'
import {
  computeRowGeometry,
  findRowAt,
  isResourceRow,
  type GroupCell,
  type GroupRow,
  type ResourceRow,
  type Row,
} from '../rows'
import { GroupLane } from './lane/GroupLane'
import { ResourceLane } from './lane/ResourceLane'
import { BodySection } from './spreadsheet/BodySection'
import { HeaderCells } from './spreadsheet/HeaderCells'
import { SuperHeaderCell } from './spreadsheet/SuperHeaderCell'
import { computeShift, type ItemPosition, Virtualizer } from '../virtual/virtualizer'
import { syncVirtualizerList } from '../virtual/virtualizer-lists'
import { useWindowScrollTracking } from './useWindowScrollTracking'
import {
  type EntityScroll,
  type ResourceTimelineGeometry,
  type ResourceTimelineSyncers,
  type ResourceTimelineVirtualizers,
  useResourceTimelineScroll,
} from './useResourceTimelineScroll'
import { AriaProxyRows, buildAriaBodyRows, buildAriaCellAttrs, getAriaTableRole } from './aria'
import { computePaneFill } from '../pane-fill'

interface ResourceTimelineLayoutNormalProps extends ResourceTimelineLayoutProps {

  fallbackBusinessHours: EventStore

  slotLiquid: boolean
  slotMinWidth: number | undefined // undefined until the labels are measured
  spreadsheetColWidthConfigs: SiblingDimConfig[]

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
  timeScrollerRef: Ref<ScrollerInterface | null> // the time pane's, for timeScroll
  maxHScroll: number | undefined // with the estimated slot width until measured, as the slot virtualizer
  entityScrollRef: RefObject<EntityScroll> // the resource the body is scrolled to. mutated in place
}

export type { EntityScroll } from './useResourceTimelineScroll'

/*
The ResourceTimeline layout, on FullGrid: a spreadsheet pane and a time pane side by side, with one
header row and one body row. FullGrid owns the panes, their sizes, the scrolling and the scrollbars.
The body's rows are virtualized here, because their heights and anchoring depend on the scroll. Composes:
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
  const [timeClientHeight, setTimeClientHeight] = useMeasuredState()
  // its own, not the view's: a new layout (after print) renders on its first measurement
  const [, setTimeClientWidth] = useMeasuredState()

  // refs
  const bodyElRef = useRef<HTMLDivElement | null>(null)

  // the latest render's geometry, for the handlers and the virtualizers. see ResourceTimelineGeometry
  const geometryRef = useRef<ResourceTimelineGeometry>({
    props,
    rowModel: props.rowModel,
    heights: [],
    tops: [],
    maxVScroll: undefined,
  })
  geometryRef.current = { ...geometryRef.current, props }

  // virtualizers
  const [virtualizerKit] = useState(() => {
    const getSlotWidth = () => geometryRef.current.props.slotWidth ?? ESTIMATED_SLOT_WIDTH
    const virtualizers: ResourceTimelineVirtualizers = {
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
      timeHeaders: [],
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

  // they attach once the grid is measured
  const [syncers] = useState<ResourceTimelineSyncers>(() => ({
    time: createGridScroller({ pane: 'time' }),
    body: createGridScroller({ section: 'body' }),
  }))

  const windowTracker = useWindowScrollTracking(
    getIsHeightAuto(context.options),
    bodyElRef,
    (entityScroll) => scroll.handleAnyEntityScroll(entityScroll), // `scroll` is defined below
    setVirtualizerViewportSize,
  )

  const scroll = useResourceTimelineScroll({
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
  const [handlers] = useState(() => {
    let slotInnerWidth: number | undefined
    let spreadsheetClientWidth: number | undefined

    const handlers = {
      // what each pane shows, whenever it changes
      handleLayout({ panes, heights }: GridLayout) {
        spreadsheetClientWidth = panes.resources.width
        handlers.handleSpreadsheetClientWidth(spreadsheetClientWidth)
        handlers.handleTimeClientWidth(panes.time.width)

        if (heights.body != null) { // no height of its own with height:auto
          handlers.handleTimeClientHeight(heights.body)
        }

        queueMicrotask(propsRef.current.timeScroll.handleRange) // once the grid can scroll there
      },
      getSpreadsheetClientWidth() {
        return spreadsheetClientWidth
      },
      handleSpreadsheetClientWidth(spreadsheetClientWidth: number) {
        if (isActiveRef.current) {
          setRef(propsRef.current.spreadsheetClientWidthRef, spreadsheetClientWidth)
        }
      },
      handleTimeClientWidth(timeClientWidth: number) {
        if (isActiveRef.current) {
          setRef(propsRef.current.timeClientWidthRef, timeClientWidth)
          setTimeClientWidth(timeClientWidth)

          virtualizers.slot.handleViewportSize(timeClientWidth)
          for (const timeHeaderVirtualizer of virtualizers.timeHeaders) {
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
      handleReady(grid: GridHandle | null) {
        syncers.time.attach(grid)
        syncers.body.attach(grid)
        setRef(propsRef.current.timeScrollerRef, grid && syncers.time)

        if (grid) {
          scroll.applyEntityScroll()
        }
      },
      handleSlotInnerWidths() {
        if (isActiveRef.current) {
          const props = propsRef.current
          const headerSlotInnerWidth = headerRowInnerWidthMap.current.get(props.tDateProfile.cellRows.length - 1)

          if (headerSlotInnerWidth != null && headerSlotInnerWidth !== slotInnerWidth) {
            slotInnerWidth = headerSlotInnerWidth
            setRef(props.slotInnerWidthRef, headerSlotInnerWidth)
          }
        }
      },
      clearSlotInnerWidth() {
        slotInnerWidth = undefined
      },
    }
    const headerRowInnerWidthMap = new RefMap<number, number>(() => { // just for timeline-header
      afterSize(handlers.handleSlotInnerWidths)
    })
    return { ...handlers, headerRowInnerWidthMap }
  })
  const { headerRowInnerWidthMap } = handlers

  const { dataGridEntityInnerHeightMap, timeEntityInnerHeightMap } = scroll // row heights

  useIsomorphicLayoutEffect(() => () => {
    handlers.clearSlotInnerWidth()
  }, [])

  // hits
  useHitTarget(bodyElRef, {
    prepareHits: scroll.prepareHits,
    queryHit(isRtl, positionLeft, positionTop): Hit | null {
      const { rowModel, heights, tops } = geometryRef.current
      const { dateProfile, tDateProfile, timeCanvasWidth } = props
      const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH
      const { dateEnv } = context
      const rowIndex = findRowAt(heights, tops, positionTop)
      const row = rowModel.rows[rowIndex] // none when below every row

      if (row && isResourceRow(row)) { // not a group's header row
        const top = tops[rowIndex]
        const hitData = computeTimelineHitData(positionLeft, timeCanvasWidth, slotWidth, isRtl, tDateProfile, dateEnv)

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
            bottom: top + heights[rowIndex],
          },
          getDayEl: () => getTimelineSlotEl(bodyElRef.current, hitData.slatIndex),
        }
      }

      return null
    },
  })

  let { dateProfile, rowModel } = props
  let { options, viewSpec } = context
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
    /* isTrimmed = */ true,
    // a column that appears later starts where the rows are, without waiting for a resize or scroll
    (groupColVirtualizer) => {
      groupColVirtualizer.viewportSize = virtualizers.row.viewportSize
      groupColVirtualizer.scroll = virtualizers.row.scroll
    },
  )
  virtualizers.timeHeaders = syncVirtualizerList(
    virtualizers.timeHeaders,
    cellRows.length,
    () => new Virtualizer<TimelineHeaderCellData>(
      (cell) => cell.key,
      undefined, // getItemStart (let Virtualizer compute it)
      (key, index, cell) => cell.colspan * (geometryRef.current.props.slotWidth ?? ESTIMATED_SLOT_WIDTH),
      rerender,
    ),
    /* isTrimmed = */ false,
    // HACK to prepopulate
    (timeHeaderVirtualizer, first) => {
      timeHeaderVirtualizer.viewportSize = first.viewportSize
      timeHeaderVirtualizer.scroll = first.scroll
    },
  )
  const { groupCols: groupColVirtualizers, timeHeaders: timeHeaderVirtualizers } = virtualizers

  // Expansion-filtered rows, including those outside the virtualized viewport.
  // `totalCnt` also includes collapsed descendants; `rowPositions` below is the mounted subset.
  const displayedRowCnt = rows.length

  /* table positions */

  scroll.updateEstimatedRowHeight()

  // totalBodyHeight is the height WITHIN the scrollers
  const [heights, tops, totalBodyHeight] = computeRowGeometry(
    rowModel,
    scroll.getRowHeight,
    /* minTotal = */ (allowVerticalScrolling && options.expandRows)
      ? timeClientHeight
      : undefined,
    scroll.scrollSlack,
  )
  const prevMaxVScroll = geometryRef.current.maxVScroll
  geometryRef.current = { ...geometryRef.current, rowModel, heights, tops }

  /* virtualize */

  const virtualizationDisabled = !options.virtualization

  // ensure in-range items are computed with most recent scroll, even tho maybe not applied yet
  // (with the previous render's maxVScroll, as the class did)
  const forcedEntityScroll = scroll.computeEntityScroll({ rowModel, heights, tops, maxVScroll: prevMaxVScroll })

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
  const [yFillTop, yFillHeight, maxVScroll] = computePaneFill(
    allowVerticalScrolling,
    computeShift(rowPositions),
    totalBodyHeight,
    timeClientHeight,
  )
  geometryRef.current = { ...geometryRef.current, maxVScroll }

  const forcedTimeScroll = scroll.computeTimeScroll(props)
  const slotDatePositions = virtualizers.slot.computePositions(props.tDateProfile.slots, virtualizationDisabled, forcedTimeScroll)
  const slotDateShift = computeShift(slotDatePositions)

  /* */

  const slotWidth = props.slotWidth ?? ESTIMATED_SLOT_WIDTH


  /* event display */

  const { splitProps, bgSlicedProps } = props

  /* business hour display */

  const { hasResourceBusinessHours, fallbackBusinessHours } = props

  // slotLiquid:true implies that slots are expanding bigger than their min, and that there are NOT any
  // horizontal scrollbars. if so, then no worries about sticky-event-titles. if so, we're able to apply
  // cropping to prevent event hover-resizers and whatnot from bleeding out of the canvas and causing
  // horizontal scrollbars when there normally wouldn't be any
  const slotLiquidClass = props.slotLiquid && classNames.crop

  const enableNowIndicator = // TODO: DRY
    options.nowIndicator &&
    isNowInTimelineRange(props.nowDate, props.dateProfile, props.tDateProfile)

  /* panes */

  const [widthOverride, setWidthOverride] = useState<DimConfig | undefined>(undefined)
  const spreadsheetWidthConfig = widthOverride || props.initialSpreadsheetWidthConfig
  const { spreadsheetColWidthConfigs, slotMinWidth } = props
  const slotCnt = tDateProfile.slotCnt
  const { resourceColumnDividerClass } = options

  // dragging the divider resizes the spreadsheet
  const latestWidthRef = useLatest({
    config: spreadsheetWidthConfig,
    resizedConfigRef: props.spreadsheetResizedWidthConfigRef,
  })
  const [initDividerDragging] = useState(() => (gridEl: HTMLElement) => {
    const ElementDraggingImpl = contextRef.current.pluginHooks.elementDraggingImpl
    const dragging = ElementDraggingImpl && new ElementDraggingImpl(gridEl, '.fg-pane-divider')

    if (dragging) {
      let isRtl: boolean
      let viewWidth: number // both panes
      let origWidth: number
      let origConfig: DimConfig
      let newConfig: DimConfig | undefined

      dragging.emitter.on('dragstart', (pev: PointerDragEvent) => {
        isRtl = computeElIsRtl(gridEl)
        viewWidth = gridEl.offsetWidth - (pev.subjectEl as HTMLElement).offsetWidth
        origWidth = handlers.getSpreadsheetClientWidth()
        origConfig = latestWidthRef.current.config
        newConfig = undefined

        dragging.setAutoScrollEnabled(false) // because gets weird with auto-scrolling time area
      })

      dragging.emitter.on('dragmove', (pev: PointerDragEvent) => {
        const newWidth = Math.min(
          origWidth + pev.deltaX * (isRtl ? -1 : 1),
          viewWidth,
        )
        newConfig = resizeDimConfig(origConfig, newWidth, viewWidth)
        setWidthOverride(newConfig)
      })

      dragging.emitter.on('dragend', () => {
        if (newConfig) {
          setRef(latestWidthRef.current.resizedConfigRef, newConfig)
        }
      })
    }

    return dragging
  })

  const [handleReady] = useState(() => {
    let dragging: ReturnType<typeof initDividerDragging> | null = null

    return (grid: GridHandle | null) => {
      dragging?.destroy()
      dragging = grid && initDividerDragging(grid.root)
      handlers.handleReady(grid)
    }
  })

  const panes = useMemo((): GridPane<any>[] => [
    {
      id: 'resources',
      width: toGridBasis(spreadsheetWidthConfig),
      columns: spreadsheetColWidthConfigs.map((config, colIndex) => ({
        id: String(colIndex),
        width: { basis: toGridBasis(config), min: config.min, grow: config.grow },
      })),
      dividerAfter: {
        className: joinClassNames(
          resourceColumnDividerClass,
          classNames.rel, // for hitX
          classNames.cursorColResizer,
        ),
        content: () => <div className={joinClassNames(classNames.hitXSkinny, classNames.z1)} />,
      },
    },
    {
      id: 'time',
      // estimated until measured, because whether it scrolls sideways changes the height left for the rows
      columns: [{ id: 'slots', width: { min: (slotMinWidth ?? ESTIMATED_SLOT_WIDTH) * slotCnt, grow: 1 } }],
    },
  ], [spreadsheetWidthConfig, spreadsheetColWidthConfigs, slotMinWidth, slotCnt, resourceColumnDividerClass])

  const tableHeaderClass = joinClassNames(
    generateClassName(options.tableHeaderClass, {
      isSticky: tableHeaderSticky,
      borderlessX,
      borderlessTop,
      borderlessBottom,
      multiMonthColumns: 0,
    }),
    classNames.flexCol,
  )
  const tableBodyClass = generateClassName(options.tableBodyClass, {
    borderlessX,
    borderlessTop,
    borderlessBottom,
    multiMonthColumns: 0,
  })
  const buildSlotHeaderDividerClass = (inTableHeader: boolean) => generateClassName(options.slotHeaderDividerClass, {
    inTableHeader,
    options: { dayMinWidth: options.dayMinWidth },
  })

  return (
    <ViewContainer
      viewSpec={viewSpec}
      attrs={{
        role: getAriaTableRole(hasNesting),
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
        hasNesting={hasNesting}
      />
      <Grid
        bare
        panes={panes}
        direction={options.direction}
        height={allowVerticalScrolling ? 'auto' : undefined}
        className={allowVerticalScrolling ? classNames.liquid : ''}
        stickyScrollbar={footerScrollbarSticky}
        onReady={handleReady}
        onLayout={handlers.handleLayout}
      >
        <div
          className={joinClassNames(
            classNames.flexCol,
            tableHeaderSticky && classNames.tableHeaderSticky,
            classNames.z1,
          )}
        >
          <Grid.Head
            height='content'
            fillerClassName={() => joinClassNames(
              generateClassName(options.fillerClass, { inTableHeader: true }),
              classNames.borderlessY,
              classNames.borderlessEnd,
            )}
            views={{
              resources: {
                paneLane: ({ x, layout }) => (
                  <div role="presentation" className={tableHeaderClass}>
                    {Boolean(superHeaderRendering) && (
                      <div
                        role="presentation"
                        className={joinClassNames(
                          options.resourceHeaderRowClass,
                          classNames.flexRow,
                          classNames.grow,
                          classNames.borderlessX,
                          classNames.borderlessTop,
                          classNames.stickyS, // it labels every column, so it doesn't scroll with them
                        )}
                        style={{ width: layout?.panes.resources.width }}
                      >
                        <SuperHeaderCell
                          cellIdPrefix={cellIdPrefix}
                          cellRowIndex={1}
                          cellColIndex={0}
                          renderHooks={superHeaderRendering}
                          indent={hasNesting && !groupColCnt /* group-cols are leftmost, making expander alignment irrelevant */}
                          colSpan={colSpecs.length}
                          indentWidth={props.indentWidth}
                        />
                      </div>
                    )}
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
                        colWidths={getColWidths(x)}
                        indent={hasNesting}
                        indentWidth={props.indentWidth}
                        rowIndex={superHeaderRowSpan}
                        cellIdPrefix={cellIdPrefix}
                        onColResize={props.onColResize}
                      />
                    </div>
                  </div>
                ),
              },
              time: {
                paneLane: () => (
                  <div role="presentation" className={joinClassNames(tableHeaderClass, classNames.rel)}>
                    {/* for screen reader users. zero-height */}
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

                    {/* for sighted users */}
                    <div // the canvas
                      aria-hidden
                      className={joinClassNames(
                        classNames.rel, // origin for now-indicator
                        classNames.flexCol,
                        classNames.grow,
                        slotLiquidClass,
                      )}
                    >
                      {cellRows.map((cells, rowIndex) => {
                        const rowLevel = cellRows.length - rowIndex - 1

                        const headerCellPositions = timeHeaderVirtualizers[rowIndex].computePositions(cells, virtualizationDisabled, forcedTimeScroll)
                        const shift = computeShift(headerCellPositions)
                        if (shift) {
                          timeHeaderVirtualizers[rowIndex].computePositions(cells, virtualizationDisabled, forcedTimeScroll)
                        }

                        return (
                          <TimelineHeaderRow
                            key={rowIndex}
                            className={joinClassNames(classNames.rel, classNames.grow, classNames.contentBox)}
                            dateProfile={props.dateProfile}
                            tDateProfile={tDateProfile}
                            nowDate={props.nowDate}
                            nowMs={props.nowMs}
                            todayRange={props.todayRange}
                            rowLevel={rowLevel}
                            cells={cells}
                            slotWidth={slotWidth}
                            innerWidthRef={headerRowInnerWidthMap.createRef(rowIndex)}
                            insetInlineStart={shift && shift[0]}
                            width={shift ? (shift[1] - shift[0]) : undefined}
                            cellStartIndex={shift && shift[2]}
                            cellCount={headerCellPositions.length}
                          />
                        )
                      })}
                      {enableNowIndicator && (
                        // TODO: make this positioned WITHIN padding
                        <TimelineNowIndicatorArrow
                          tDateProfile={tDateProfile}
                          nowMs={props.nowMs}
                          slotWidth={slotWidth}
                        />
                      )}
                    </div>
                  </div>
                ),
              },
            }}
          />
          {/* the line under the header, up to the divider between the panes on both sides */}
          <Grid.Head
            id='head-divider'
            height='content'
            fillerClassName={() => buildSlotHeaderDividerClass(false)}
            views={{
              resources: { paneLane: () => <div className={buildSlotHeaderDividerClass(true)} /> },
              time: { paneLane: () => <div className={buildSlotHeaderDividerClass(false)} /> },
            }}
          />
        </div>

        <div className={joinClassNames(classNames.flexCol, classNames.z0)}>
          <Grid.Body
            id='body'
            rows={BODY_ROWS}
            rowKey='key'
            rowHeight={Math.max(totalBodyHeight, 1)} // a row can't be empty
            height={allowVerticalScrolling ? FILL : undefined}
            fillerClassName={() => joinClassNames(
              generateClassName(options.fillerClass, { inTableHeader: false }),
              classNames.borderlessX,
              classNames.borderlessBottom,
            )}
            views={{
              resources: {
                paneLane: ({ x }) => (
                  <div role="presentation" className={tableBodyClass}>
                    <BodySection
                      cellIdPrefix={cellIdPrefix}
                      inTreeGrid={hasNesting}
                      groupRowPositions={groupRowPositions}
                      resourceRowPositions={resourceRowPositions}
                      groupColPositions={groupColPositions}
                      displayedRowCnt={displayedRowCnt}
                      colWidths={getColWidths(x)}
                      colSpecs={colSpecs}
                      rowInnerHeightRefMap={dataGridEntityInnerHeightMap}
                      headerRowSpan={totalHeaderRowSpan}
                      indentWidth={props.indentWidth}
                    />
                  </div>
                ),
              },
              time: {
                paneLane: () => (
                  <div
                    role="presentation"
                    className={joinClassNames(
                      tableBodyClass,
                      classNames.rel, // origin for the rows, slots, and anything else in them
                      slotLiquidClass,
                    )}
                    // the slots continue below the rows
                    style={{ minHeight: allowVerticalScrolling ? timeClientHeight : undefined }}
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
                        <TimelineNowIndicatorLine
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
                              inTreeGrid={hasNesting}
                              cellRowIndex={1 + totalHeaderRowSpan + rowPosition.item.index}
                              cellColIndex={colSpecs.length}
                              group={group}
                              borderBottom={rowPosition.index < displayedRowCnt - 1}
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
                            {...splitProps[resource.id]}
                            key={resource.id /* TODO: use rowPosition.key? */}
                            role="presentation"
                            cellIdPrefix={cellIdPrefix}
                            inTreeGrid={hasNesting}
                            cellRowIndex={1 + totalHeaderRowSpan + rowPosition.item.index}
                            cellColIndex={colSpecs.length}
                            className={classNames.fillX}
                            resource={resource}
                            dateProfile={dateProfile}
                            tDateProfile={tDateProfile}
                            nowMs={props.nowMs}
                            todayRange={props.todayRange}
                            businessHours={resource.businessHours || fallbackBusinessHours}
                            borderBottom={rowPosition.index < displayedRowCnt - 1}

                            // ref
                            heightRef={timeEntityInnerHeightMap.createRef(resource.id)}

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
                  </div>
                ),
              },
            }}
          />
        </div>
      </Grid>
    </ViewContainer>
  )
})

const BODY_ROWS = [{ key: 'rows' }]
const FILL = { grow: 1 }

// the same array for the same axis, for memoized components
const colWidthsByAxis = new WeakMap<Surface['x'], number[]>()

function getColWidths(x: Surface['x']): number[] {
  let widths = colWidthsByAxis.get(x)

  if (!widths) {
    widths = Array.from({ length: x.count }, (_, i) => x.edge(i + 1) - x.edge(i))
    colWidthsByAxis.set(x, widths)
  }

  return widths
}

function incrementCounter(n: number): number {
  return n + 1
}
