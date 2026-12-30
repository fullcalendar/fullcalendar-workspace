import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  computeScale,
  computeViewBorderless,
  DateProfile,
  DayRange,
  EventStore,
  generateClassName,
  getFooterScrollbarSticky,
  getIsHeightAuto,
  getTableHeaderSticky,
  Grid,
  Hit,
  PlainMs,
  setRef,
  SlicedProps,
  SplittableProps,
  useHitTarget,
  useIsomorphicLayoutEffect,
  useViewContext,
  ViewContainer,
  warn,
  ZonedMs,
  KeyboardGridContext,
  type GridHandle,
  type GridColumnGroup,
  type GridSurface,
  type GridTier,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { type GroupNode, type ResourceNode } from '../../resource/resource-hierarchy'
import { ResourceEntityExpansions } from '../../resource/store/reducers/resource-entity-expansions'
import { getTimelineSlotEl } from '../../timeline/components/timeline-slot-el'
import { TimelineBg } from '../../timeline/components/TimelineBg'
import { TimelineNowIndicatorArrow } from '../../timeline/components/TimelineNowIndicatorArrow'
import { TimelineNowIndicatorLine } from '../../timeline/components/TimelineNowIndicatorLine'
import { TimelineSlats } from '../../timeline/components/TimelineSlats'
import { buildSlotColumns } from '../../timeline/slot-columns'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { isNowInTimelineRange, TimelineDateProfile } from '../../timeline/timeline-date-profile'
import { computeTimelineHitData } from '../../timeline/timeline-positioning'
import { TimelineRange } from '../../timeline/TimelineLaneSlicer'
import { useTimelineHeader } from '../../timeline/useTimelineHeader'
import { getResourceFieldValue, type ColHeaderRenderHooks, type ProcessedColSpec } from '../col-options'
import { DimConfig, toGridBasis, type SiblingDimConfig } from '../col-positioning'
import { buildRowModel, findLastRow, getRowChildren, isResourceRow, type Row } from '../rows'
import { ROW_BORDER_WIDTH } from '../useCellHeight'
import { GroupLane } from './lane/GroupLane'
import { ResourceLane } from './lane/ResourceLane'
import { ResourcePrintLane } from './lane/ResourcePrintLane'
import { PaneResizer } from './PaneResizer'
import { HeaderCell, type ColResizing } from './spreadsheet/HeaderCell'
import { ResourceCell } from './spreadsheet/ResourceCell'
import { ResourceGroupCell } from './spreadsheet/ResourceGroupCell'
import { ResourceGroupHeaderCell } from './spreadsheet/ResourceGroupHeaderCell'
import { SuperHeaderCell } from './spreadsheet/SuperHeaderCell'

export interface ResourceTimelineLayoutProps {
  className?: string
  labelId: string | undefined
  labelStr: string | undefined
  forPrint: boolean

  tDateProfile: TimelineDateProfile
  dateProfile: DateProfile
  nowDate: PlainMs
  nowMs: ZonedMs // exact instant of nowDate
  todayRange: DayRange

  // resources
  resourceHierarchy: (GroupNode | ResourceNode)[]
  resourceEntityExpansions: ResourceEntityExpansions
  colSpecs: ProcessedColSpec[]
  groupColCnt: number
  superHeaderRendering: ColHeaderRenderHooks | null

  // events
  splitProps: { [key: string]: SplittableProps }
  bgSlicedProps: SlicedProps<TimelineRange>
  fallbackBusinessHours: EventStore | null // of a resource without its own. null when no resource has any

  // resource area
  spreadsheetWidthConfig: DimConfig
  spreadsheetResizedWidthConfigRef: Ref<DimConfig>
  spreadsheetColWidthConfigs: SiblingDimConfig[]
  spreadsheetColWidths: number[] | undefined // measured on screen. print keeps their proportions
  indentWidth: number | undefined
  onColResize: (colIndex: number, newWidth: number) => void // stable

  // time area
  slotWidth: number | undefined
  slotMinWidth: number | undefined // undefined until the labels are measured
  slotLiquid: boolean // all slots fit
  printScrollX: number // where the paper starts

  // for the view's measurements and scroll
  spreadsheetClientWidthRef: Ref<number>
  timeClientWidthRef: Ref<number>
  slotInnerWidthRef: Ref<number>
  onGrid: (grid: GridHandle | null) => void
  onRange: () => void
}

/*
The ResourceTimeline layout, on FullGrid: a pane of resource columns and a pane whose columns are the
slots. A row is a resource, or a group of them, with a cell in each resource column and a lane across all
slots. FullGrid owns the rows' tree, sizes, scrolling, virtualization and accessibility. In print, every
row is included, and pages break between them, and within one only when it's taller than a page
*/
export const ResourceTimelineLayout = memo(function ResourceTimelineLayout(props: ResourceTimelineLayoutProps) {
  const context = useViewContext()
  const { options } = context
  const { dateProfile, tDateProfile, nowDate, nowMs, todayRange, slotWidth, forPrint } = props
  const { colSpecs, groupColCnt, superHeaderRendering, indentWidth, splitProps, bgSlicedProps } = props
  const { borderlessX, borderlessTop, borderlessBottom } = computeViewBorderless(options)
  const verticalScrolling = !forPrint && !getIsHeightAuto(options)
  const tableHeaderSticky = !forPrint && getTableHeaderSticky(options)
  const virtualization = !forPrint && options.virtualization

  const canvasRef = useRef<HTMLDivElement | null>(null) // of the time pane's body
  const gridRef = useRef<GridHandle | null>(null)
  const slatStartIndexRef = useRef(0) // the first slot in the document

  // Rows
  // -----------------------------------------------------------------------------------------------

  const { printMaxRows } = options
  const { rows, byKey, hasNesting, isTruncated } = useMemo(
    () => buildRowModel(props.resourceHierarchy, groupColCnt, forPrint ? printMaxRows : undefined),
    [props.resourceHierarchy, groupColCnt, forPrint, printMaxRows],
  )
  useMemo(() => {
    if (isTruncated) {
      warn(`Rows truncated for print. Only included the first ${printMaxRows} rows.`)
    }
  }, [isTruncated, printMaxRows])

  // print shows every row, collapsed ones too
  const expansions = forPrint ? NO_EXPANSIONS : props.resourceEntityExpansions
  const expansionDefault = forPrint || options.resourcesInitiallyExpanded
  const { dispatch } = context
  const tree = useMemo(() => ({
    children: getRowChildren,
    expanded: expansions,
    defaultExpanded: expansionDefault,
    onExpandedChange: (_next: ResourceEntityExpansions, change: { key: string | number, expanded: boolean }) => {
      dispatch({
        type: 'SET_RESOURCE_ENTITY_EXPANDED',
        id: String(change.key),
        isExpanded: change.expanded,
      })
    },
  }), [expansions, expansionDefault, dispatch])

  const lastRow = useMemo(
    () => findLastRow(rows, expansions, expansionDefault),
    [rows, expansions, expansionDefault],
  )
  const isLastGroupCell = (key: string | number) => lastRow.groups.some((group) => group.key === key)

  // of a resource's cells, or of a group column's cell
  const buildRowClass = (isLast: boolean) => joinClassNames(
    options.resourceRowClass,
    classNames.borderlessX,
    classNames.borderlessTop,
    isLast && classNames.borderlessBottom,
  )

  // Columns
  // -----------------------------------------------------------------------------------------------

  const [widthOverride, setWidthOverride] = useState<DimConfig | undefined>(undefined)
  const spreadsheetWidthConfig = widthOverride || props.spreadsheetWidthConfig
  const { spreadsheetColWidthConfigs, spreadsheetColWidths, slotMinWidth, printScrollX } = props
  const { resourceColumnDividerClass, eventsHint } = options
  const { slotCnt } = tDateProfile

  // read live by the resizers
  const latestRef = useRef({ props, spreadsheetWidthConfig })
  latestRef.current = { props, spreadsheetWidthConfig }

  const [colResizing] = useState((): ColResizing => ({
    getGridEl: () => gridRef.current.root,
    getWidth(colIndex) {
      const axis = gridRef.current.axis({ pane: 'resources' })

      return axis.edge(colIndex + 1) - axis.edge(colIndex)
    },
    onResize(colIndex, newWidth) {
      latestRef.current.props.onColResize(colIndex, newWidth)
    },
  }))
  const [renderPaneResizer] = useState(() => {
    let paneWidth: number | undefined

    return {
      setPaneWidth(width: number) {
        paneWidth = width
      },
      render: () => (
        <PaneResizer
          getGridEl={() => gridRef.current.root}
          getConfig={() => latestRef.current.spreadsheetWidthConfig}
          getWidths={() => ({ pane: paneWidth, view: gridRef.current.root.offsetWidth })}
          onResize={setWidthOverride}
          onResizeEnd={() => {
            setRef(latestRef.current.props.spreadsheetResizedWidthConfigRef, latestRef.current.spreadsheetWidthConfig)
          }}
        />
      ),
    }
  })

  const columnGroups = useMemo((): GridColumnGroup<Row>[] => {
    const totalColWidth = (spreadsheetColWidths || []).reduce((sum, width) => sum + width, 0)

    return [
      {
        id: 'resources',
        width: toGridBasis(spreadsheetWidthConfig),
        columns: colSpecs.map((colSpec, i) => ({
          id: String(i),
          rowHeader: i < groupColCnt || colSpec.isMain,
          mergeBy: i < groupColCnt ? (row: Row) => row.groups[i].key : undefined,
          width: forPrint ? {
            // the screen's proportions, or equal ones when it wasn't measured
            basis: 0,
            grow: totalColWidth ? spreadsheetColWidths[i] / totalColWidth : 1 / colSpecs.length,
          } : {
            basis: toGridBasis(spreadsheetColWidthConfigs[i]),
            min: spreadsheetColWidthConfigs[i].min,
            grow: spreadsheetColWidthConfigs[i].grow,
          },
        })),
        dividerAfter: {
          className: joinClassNames(resourceColumnDividerClass),
          handle: renderPaneResizer.render,
        },
      },
      {
        id: 'time',
        laneHeader: eventsHint,
        virtualX: virtualization,
        columns: buildSlotColumns(
          tDateProfile,
          // estimated until measured, because whether it scrolls sideways changes the height left for the rows
          slotMinWidth ?? ESTIMATED_SLOT_WIDTH,
          forPrint ? (slotWidth ?? ESTIMATED_SLOT_WIDTH) * slotCnt : undefined,
        ),
        printStart: printScrollX,
      },
    ]
  }, [
    spreadsheetWidthConfig, spreadsheetColWidthConfigs, forPrint && spreadsheetColWidths, colSpecs, groupColCnt,
    resourceColumnDividerClass, eventsHint, virtualization, tDateProfile, slotCnt, slotMinWidth, forPrint,
    forPrint && slotWidth, printScrollX,
  ])

  const headerRowClass = joinClassNames(
    options.resourceHeaderRowClass,
    classNames.contentBox,
    classNames.borderlessX,
    classNames.borderlessTop,
  )
  const resourceTiers: GridTier<Row>[] = [{
    id: 'columns',
    className: joinClassNames(headerRowClass, classNames.borderlessBottom),
    cell({ index }) {
      const colSpec = colSpecs[index]

      return (
        <HeaderCell
          colSpec={colSpec}
          colIndex={index}
          indent={hasNesting && colSpec.isMain}
          indentWidth={indentWidth}
          resizing={!forPrint && index < colSpecs.length - 1 ? colResizing : undefined}
        />
      )
    },
  }]
  if (superHeaderRendering) {
    resourceTiers.unshift({
      id: 'super',
      className: headerRowClass,
      mergeBy: mergeAll,
      cell: () => (
        <SuperHeaderCell
          renderHooks={superHeaderRendering}
          indent={hasNesting && !groupColCnt /* group-cols are leftmost, making expander alignment irrelevant */}
          indentWidth={indentWidth}
        />
      ),
    })
  }

  const timeTiers = useTimelineHeader({
    dateProfile,
    tDateProfile,
    nowDate,
    nowMs,
    todayRange,
    slotInnerWidthRef: forPrint ? undefined : props.slotInnerWidthRef,
  })

  // Grid
  // -----------------------------------------------------------------------------------------------

  const requestedResourceIdRef = useRef<string | null>(null)

  const [handlers] = useState(() => {
    const handlers = {
      handleGrid(grid: GridHandle | null) {
        gridRef.current = grid
        latestRef.current.props.onGrid(grid)
        handlers.applyResourceRequest()
      },
      handleResourceRequest(resourceId: string) {
        requestedResourceIdRef.current = resourceId
        handlers.applyResourceRequest()
      },
      // The resource might not have a row yet, such as when it's added within batchRendering. Tries again
      // after each commit then
      applyResourceRequest() {
        const row = requestedResourceIdRef.current

        if (row != null && gridRef.current?.scrollTo({ section: 'body', row })) {
          requestedResourceIdRef.current = null
        }
      },
    }
    return handlers
  })

  useIsomorphicLayoutEffect(handlers.applyResourceRequest)

  const { emitter } = context
  useIsomorphicLayoutEffect(() => {
    emitter.on('_resourceScrollRequest', handlers.handleResourceRequest)

    return () => {
      emitter.off('_resourceScrollRequest', handlers.handleResourceRequest)
    }
  }, [emitter])

  useHitTarget(canvasRef, {
    queryHit(isRtl, positionLeft, positionTop, elWidth, elHeight): Hit | null {
      const grid = gridRef.current
      const scale = computeScale(canvasRef.current, elWidth, elHeight)
      const place = grid?.rowAt({ section: 'body' }, positionTop / scale.y) // none when below every row
      const row = place && byKey.get(place.row)

      if (row && isResourceRow(row) && slotWidth != null) { // not a group's header row
        const hitData = computeTimelineHitData(
          positionLeft,
          slotWidth * slotCnt * scale.x, // not the element's, which can include the room of a scrollbar
          slotWidth * scale.x,
          isRtl,
          tDateProfile,
          context.dateEnv,
        )

        if (!hitData) { // in the dead tail of a DST-truncated slot
          return null
        }

        const axis = grid.axis({ section: 'body' })

        return {
          dateProfile,
          dateSpan: {
            ...hitData.dateSpan,
            resourceId: row.entity.id,
          },
          rect: {
            ...hitData.rect,
            top: axis.edge(place.index) * scale.y,
            bottom: axis.edge(place.index + 1) * scale.y,
          },
          getDayEl: () => getTimelineSlotEl(canvasRef.current, hitData.slatIndex, slatStartIndexRef.current),
        }
      }

      return null
    },
  })

  // Rendering
  // -----------------------------------------------------------------------------------------------

  const enableNowIndicator =
    !forPrint &&
    options.nowIndicator &&
    slotWidth != null &&
    isNowInTimelineRange(nowDate, dateProfile, tDateProfile)

  // the part of the time pane that's in the document
  const getClip = ({ clipX }: GridSurface) => virtualization ? {
    clipStart: clipX.origin,
    clipEnd: clipX.origin + clipX.size,
  } : undefined

  // On screen, a pane's row has the class. In print it's around both panes, so each cell needs its own
  const wrapPrintCell = (cell: ReactNode, isLast: boolean) => forPrint
    ? <div className={joinClassNames(buildRowClass(isLast), classNames.flexRow)}>{cell}</div>
    : cell

  const tableDisplayInfo = {
    borderlessX,
    borderlessTop,
    borderlessBottom,
    multiMonthColumns: 0,
  }

  return (
    <ViewContainer
      viewSpec={context.viewSpec}
      className={joinClassNames(
        !forPrint && classNames.flexCol,
        props.className,
        generateClassName(options.tableClass, tableDisplayInfo),
      )}
    >
      <Grid
        bare
        semantics
        navigation='cells'
        id={`${context.baseId}rt`}
        label={props.labelStr}
        labelledBy={props.labelId}
        print={forPrint}
        columnGroups={columnGroups}
        direction={options.direction}
        height={verticalScrolling ? 'auto' : undefined}
        className={verticalScrolling ? classNames.liquid : ''}
        stickyScrollbar={getFooterScrollbarSticky(options)}
        onReady={handlers.handleGrid}
        onLayout={(layout) => {
          renderPaneResizer.setPaneWidth(layout.panes.resources.width)
          setRef(props.spreadsheetClientWidthRef, layout.panes.resources.width)
          setRef(props.timeClientWidthRef, layout.panes.time.width)
          queueMicrotask(props.onRange) // once the grid can scroll there
        }}
      >
        <Grid.Group
          kind='head'
          className={joinClassNames(
            generateClassName(options.tableHeaderClass, { ...tableDisplayInfo, isSticky: tableHeaderSticky }),
            !forPrint && classNames.flexCol, // there it's part of a table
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
            dividerAfter={{
              split: true, // up to the divider between the panes on both sides
              className: ({ pane }) => generateClassName(options.slotHeaderDividerClass, {
                inTableHeader: forPrint || pane === 'resources',
                options: { dayMinWidth: options.dayMinWidth },
              }),
            }}
            views={{
              resources: { tiers: resourceTiers },
              time: {
                tiers: timeTiers,
                overlay: enableNowIndicator ? (surface) => (
                  <TimelineNowIndicatorArrow
                    tDateProfile={tDateProfile}
                    nowMs={nowMs}
                    slotWidth={slotWidth}
                    clipStart={getClip(surface)?.clipStart}
                  />
                ) : undefined,
              },
            }}
          />
        </Grid.Group>

        <KeyboardGridContext.Provider value>
          <Grid.Group
            kind='body'
            className={joinClassNames(
              generateClassName(options.tableBodyClass, tableDisplayInfo),
              !forPrint && classNames.flexCol,
              classNames.z0,
            )}
          >
            <Grid.Body<Row>
              id='body'
              rows={rows}
              rowKey='key'
              tree={tree}
              rowHeight={forPrint ? 'content' : 'auto'}
              estimate={ESTIMATED_ROW_HEIGHT}
              expandRows={options.expandRows ? isResourceRow : undefined}
              virtualY={virtualization}
              height={verticalScrolling ? FILL : undefined}
              fillerClassName={() => joinClassNames(
                generateClassName(options.fillerClass, { inTableHeader: false }),
                classNames.borderlessX,
                classNames.borderlessBottom,
              )}
              rowClassName={({ row, merge }) => (
                forPrint ? classNames.breakInsideAvoid :
                  merge ? buildRowClass(isLastGroupCell(merge.key)) :
                    isResourceRow(row) ? buildRowClass(row === lastRow) : ''
              )}
              views={{
                resources: {
                  wide: {
                    when: isGroupRow,
                    cell: ({ row, tree, reportHeight }) => (
                      <ResourceGroupHeaderCell
                        group={row.entity as any}
                        expander={tree}
                        isLastRow={row === lastRow}
                        indentWidth={indentWidth}
                        reportHeight={reportHeight}
                      />
                    ),
                  },
                  cell({ row, column, tree, reportHeight }) {
                    const colIndex = Number(column.id)
                    const colSpec = colSpecs[colIndex]

                    if (colIndex < groupColCnt) {
                      const { key, group } = row.groups[colIndex]
                      const isLast = isLastGroupCell(key)

                      return wrapPrintCell(
                        <ResourceGroupCell
                          colSpec={colSpec}
                          fieldValue={group.value}
                          isFirstCol={!colIndex}
                          isLastRow={isLast}
                          reportHeight={reportHeight}
                        />,
                        isLast,
                      )
                    }

                    if (isResourceRow(row)) {
                      return wrapPrintCell(
                        <ResourceCell
                          colSpec={colSpec}
                          resource={row.entity}
                          field={colSpec.field || 'title'}
                          fieldValue={getResourceFieldValue(colSpec, row.entity, row.resourceFields)}
                          indent={tree.depth + Number(hasNesting) /* in a tree, room for the expander */}
                          expander={tree.hasChildren ? tree : undefined}
                          indentWidth={indentWidth}
                          isFirstCol={!colIndex}
                          isLastRow={row === lastRow}
                          reportHeight={reportHeight}
                        />,
                        row === lastRow,
                      )
                    }
                  },
                },
                time: {
                  canvasRef,
                  background(surface) {
                    const clip = getClip(surface)
                    slatStartIndexRef.current = surface.columns.start

                    return (
                      <>
                        <TimelineSlats
                          dateProfile={dateProfile}
                          tDateProfile={tDateProfile}
                          nowDate={nowDate}
                          nowMs={nowMs}
                          todayRange={todayRange}
                          slatStartIndex={surface.columns.start}
                          slatEndIndex={surface.columns.end}
                          slotWidth={slotWidth ?? ESTIMATED_SLOT_WIDTH}
                        />
                        <TimelineBg
                          tDateProfile={tDateProfile}
                          nowMs={nowMs}
                          todayRange={todayRange}
                          bgEventSegs={bgSlicedProps.bgEventSegs}
                          businessHourSegs={props.fallbackBusinessHours ? null : bgSlicedProps.businessHourSegs}
                          dateSelectionSegs={forPrint ? null : bgSlicedProps.dateSelectionSegs}
                          eventResizeSegs={(!forPrint && bgSlicedProps.eventResize) ? bgSlicedProps.eventResize.segs : null}
                          slotWidth={slotWidth}
                          {...clip}
                        />
                      </>
                    )
                  },
                  overlay: enableNowIndicator ? (surface) => (
                    <TimelineNowIndicatorLine
                      tDateProfile={tDateProfile}
                      nowMs={nowMs}
                      slotWidth={slotWidth}
                      clipStart={getClip(surface)?.clipStart}
                    />
                  ) : undefined,
                  rowLane(lane) {
                    const { row, reportHeight } = lane
                    const isLastRow = row === lastRow

                    if (!isResourceRow(row)) {
                      return <GroupLane group={row.entity} isLastRow={isLastRow} reportHeight={reportHeight} />
                    }

                    const laneProps = {
                      ...splitProps[row.entity.id],
                      resource: row.entity,
                      dateProfile,
                      tDateProfile,
                      nowMs,
                      todayRange,
                      slotWidth,
                      isLastRow,
                      businessHours: row.entity.businessHours || props.fallbackBusinessHours,
                    }

                    return forPrint ? (
                      <ResourcePrintLane {...laneProps} dateSelection={null} eventDrag={null} eventResize={null} />
                    ) : (
                      <ResourceLane {...laneProps} isCropped={props.slotLiquid} reportHeight={reportHeight} reportItems={virtualization ? lane.reportItems : undefined} {...getClip(lane)} />
                    )
                  },
                },
              }}
            />
          </Grid.Group>
        </KeyboardGridContext.Provider>
      </Grid>
    </ViewContainer>
  )
})

const NO_EXPANSIONS: ResourceEntityExpansions = {}
const FILL = { grow: 1 }
const ESTIMATED_ROW_HEIGHT = 40 + ROW_BORDER_WIDTH

function isGroupRow(row: Row): boolean {
  return !isResourceRow(row)
}

function mergeAll(): string {
  return ''
}
