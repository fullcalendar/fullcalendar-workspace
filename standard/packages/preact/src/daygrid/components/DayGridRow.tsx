import { InlineWeekNumberInfo } from '../../day-table/info-types'
import { SlicedEventInteraction } from '../../interactions/event-interaction-state'
import { DayRange } from '../../datelib/date-range'
import { PlainMs } from '../../datelib/marker'
import { joinDateTimeFormatParts } from '../../datelib/formatting-utils'
import { buildEventRangeKey, sortEventSegs, EventRangeProps } from '../../event-segs/event-ranges'
import { getEventRangeMeta } from '../../events/components/event-display-info'
import { SlicedCoordRange } from '../../event-segs/coord-range'
import { DateProfile } from '../../date-profile/DateProfileGenerator'
import { BgEvent, renderFill } from '../../events/components/BgEvent'
import { DayTableCell } from '../../day-table/day-grid-range'
import { RefMap } from '../../util/RefMap'
import { isPropsEqualShallow } from '../../util/object'
import { createFormatter } from '../../datelib/formatting'
import { useAfterSize } from '../../layout/useAfterSize'
import { buildDateStr, buildNavLinkAttrs } from '../../views/nav-link'
import { joinClassNames } from '../../util/html'
import { CustomContent } from '../../render-hook/CustomContent'
import { useViewContext } from '../../context/useViewContext'
import { useViewOptions } from '../../context/useGranularContexts'
import { useRenderHookEl } from '../../render-hook/useRenderHookEl'
import { renderText } from '../../render-hook/render-hook-types'
import { DayGridEvent } from './DayGridEvent'
import { ViewContext } from '../../context/ViewContext'
import {
  createContext, memo, useContext, useMemo, useRef, useState,
  type ReactElement, type ReactNode, type Ref,
} from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useLatest } from '../../hooks/useLatest'
import { useReportedSize } from '../../layout/useReportedSize'
import { DayRowEventRangePart, getDayGridSegKey } from '../day-row-range'
import { DayGridCell, type DayGridCellProps } from './DayGridCell'
import { COL_BORDER_WIDTH } from '../../layout/border-widths'
import { MeasuredHeightHarness } from '../../layout/MeasuredHeightHarness'
import {
  type Slice,
  getSliceKey,
} from '../../seg-placement/kernel'
import {
  type DayGridPlacementColumn,
  type DayGridSourceSeg,
  DEFAULT_LEVEL_CAPACITY,
  buildDayGridPopoverSegs,
  buildDayGridLevelPlacements,
  buildDayGridPixelPlacements,
  computeDayGridDomCandidateMaxLevels,
  computeDayGridMoreLinkTakesLevel,
  estimateLevelCapacity,
  resolveDayGridPlacementMode,
} from '../seg-placement-adapter'
import {
  type DayGridPrintBandSlot,
  type DayGridPrintPlan,
  buildDayGridPrintColumns,
  buildDayGridPrintPlan,
  getDayGridPrintSliceKey,
} from '../print-adapter'
import classNames from '../../styles.module.css'
import {
  DAY_GRID_BG_EVENT_Z_CLASS,
  DAY_GRID_EVENT_Z_CLASS,
  DAY_GRID_HIGHLIGHT_Z_CLASS,
  DAY_GRID_INTERACTION_Z_CLASS,
  DAY_GRID_NON_BUSINESS_Z_CLASS,
} from './z-index'

// what a row shows, wherever its cells are
export interface DayGridRowContentProps {
  dateProfile: DateProfile
  todayRange: DayRange
  cells: DayTableCell[]
  cellIsNarrow: boolean
  cellIsMicro: boolean
  showDayNumbers: boolean
  showWeekNumbers?: boolean
  forPrint: boolean
  isPrintWeek?: boolean // a week on paper, not TimeGrid's all-day row. see DayGridCell

  // content
  fgEventSegs: (SlicedCoordRange & EventRangeProps)[]
  bgEventSegs: (SlicedCoordRange & EventRangeProps)[]
  businessHourSegs: (SlicedCoordRange & EventRangeProps)[]
  dateSelectionSegs: (SlicedCoordRange & EventRangeProps)[]
  eventDrag: SlicedEventInteraction<SlicedCoordRange> | null
  eventResize: SlicedEventInteraction<SlicedCoordRange> | null
  eventSelection: string
  dayMaxEvents: boolean | number
  dayMaxEventRows: boolean | number

  // dimensions
  moreLinkHeight?: number
}

export interface DayGridRowProps extends DayGridRowContentProps {
  borderBottom?: boolean
  className?: string
  basis?: number // height before growing
  heightRef?: Ref<number>
}

interface DayGridRowContent {
  weekNumberNode: ReactNode
  cells: (DayGridCellProps & { key: string })[]
}

const DEFAULT_WEEK_NUM_FORMAT = createFormatter({ week: 'narrow' })

/*
One row of day cells, outside of a FullGrid. For MultiMonth's months on screen
*/
export const DayGridRow = memo(function DayGridRow(props: DayGridRowProps) {
  const context = useViewContext()
  const { weekNumberNode, cells } = useDayGridRowContent(props)
  const rootElRef = useReportedSize({ watchHeight: true, heightRef: props.heightRef })

  return (
    <div
      role='row'
      aria-label={buildDateStr(context, props.cells[0].date, 'week')}
      className={joinClassNames(
        context.options.dayRowClass,
        props.className,
        classNames.flexRow,
        classNames.rel, // origin for the inline week number
        classNames.borderlessX,
        classNames.borderlessTop,
        !props.borderBottom && classNames.borderlessBottom,
        classNames.isolate,
      )}
      style={{
        flexBasis: props.basis,
      }}
      ref={rootElRef}
    >
      {weekNumberNode}
      {cells.map(({ key, ...cellProps }) => <DayGridCell key={key} {...cellProps} />)}
    </div>
  )
})

const RowContentContext = createContext<DayGridRowContent>(null)

/*
Around the cells of a FullGrid's row, which are DayGridRowCells. FullGrid draws it again whenever it
draws the row, so this keeps what the cells get while its own props are the same
*/
export function DayGridRowScope({ children, ...props }: DayGridRowContentProps & { children: ReactNode }) {
  const propsRef = useRef(props)

  if (!isPropsEqualShallow(propsRef.current, props)) {
    propsRef.current = props
  }

  const content = useDayGridRowContent(propsRef.current)

  return (
    <RowContentContext.Provider value={content}>
      {content.weekNumberNode}
      {children}
    </RowContentContext.Provider>
  )
}

export function DayGridRowCell({ col }: { col: number }) {
  const { key, ...cellProps } = useContext(RowContentContext).cells[col]

  return <DayGridCell key={key} {...cellProps} inGrid />
}

/*
Places the foreground events of a row from the cells' and the events' measured heights, again after
each size change. See seg-placement-adapter and print-adapter
*/
function useDayGridRowContent(props: DayGridRowContentProps): DayGridRowContent {
  const context = useViewContext()
  const { cells } = props
  const { options } = context

  const [measureCount, setMeasureCount] = useState(0) // to place again after measuring
  const propsRef = useLatest(props)
  // grows only. see updateAutoPlacementRatchets
  const levelCapacityRef = useRef(DEFAULT_LEVEL_CAPACITY)

  const scheduleSegPositioning = useAfterSize(() => {
    if (!props.forPrint) {
      updateAutoPlacementRatchets(props, measures, levelCapacityRef)
      setMeasureCount(incrementCounter)
    }
  })

  // print-only. band thickness is row-wide while slots render per-cell, so this lives here
  const schedulePrintSegHeights = useAfterSize(() => {
    if (props.forPrint) {
      setMeasureCount(incrementCounter)
    }
  })

  const [measures] = useState(() => {
    const measures: RowMeasures = {
      headerHeightRefMap: new RefMap<string, number>(scheduleSegPositioning),
      mainHeightRefMap: new RefMap<string, number>(() => {
        // Recorded in every screen mode so a row that becomes liquid already knows its
        // ceiling, but only a liquid row's placement depends on it.
        const { dayMaxEvents, dayMaxEventRows } = propsRef.current
        const fgLiquidHeight = dayMaxEvents === true || dayMaxEventRows === true
        if (fgLiquidHeight) {
          scheduleSegPositioning()
        }
      }),
      // Every screen slice (whole or partial) reports its occupied height here.
      sliceHeightRefMap: new RefMap<string, number>(scheduleSegPositioning),
      createPrintSegHeightRefMap: () => new RefMap<string, number>(schedulePrintSegHeights),
      printSegHeightRefMap: undefined,
    }
    measures.printSegHeightRefMap = measures.createPrintSegHeightRefMap()

    return measures
  })

  // print heights start over on each print
  useIsomorphicLayoutEffect(() => {
    if (!props.forPrint) {
      measures.printSegHeightRefMap = measures.createPrintSegHeightRefMap()
    }
  }, [props.forPrint])

  const weekDateMarker = props.cells[0].date
  const fgEventSegs = useMemo(
    () => sortEventSegs(props.fgEventSegs, options.eventOrder, context.dateEnv.zone),
    [props.fgEventSegs, options.eventOrder, context.dateEnv.zone],
  )
  const printPlan: DayGridPrintPlan | null = useMemo(
    () => props.forPrint
      ? buildDayGridPrintPlan(fgEventSegs, options.eventOrderStrict, options.eventSlicing, cells.length)
      : null,
    [props.forPrint, fgEventSegs, options.eventOrderStrict, options.eventSlicing, cells.length],
  )
  const hasNavLink = options.navLinks
  const weekNumberRenderProps = useMemo(
    () => buildWeekNumberRenderProps(weekDateMarker, context, props.cellIsNarrow, hasNavLink),
    [weekDateMarker, context, props.cellIsNarrow, hasNavLink],
  )

  return useMemo(
    () => buildRowContent(
      props,
      context,
      measures,
      levelCapacityRef.current,
      fgEventSegs,
      printPlan,
      weekNumberRenderProps,
    ),
    [props, context, measureCount, fgEventSegs, printPlan, weekNumberRenderProps],
  )
}

function buildRowContent(
  props: DayGridRowContentProps,
  context: ViewContext,
  measures: RowMeasures,
  levelCapacity: number,
  fgEventSegs: (SlicedCoordRange & EventRangeProps)[],
  printPlan: DayGridPrintPlan | null,
  weekNumberRenderProps: InlineWeekNumberInfo,
): DayGridRowContent {
  const { cells } = props
  const { options } = context
  const { headerHeightRefMap, mainHeightRefMap } = measures
  const weekDateMarker = cells[0].date
  const hasNavLink = options.navLinks
  const screenFgLiquidHeight = props.dayMaxEvents === true || props.dayMaxEventRows === true
  let printColumns: DayGridPrintBandSlot[][] | null = null
  let screenColumns: DayGridPlacementColumn[] | null = null
  let screenSliceCoords: ReadonlyMap<string, number> = new Map()
  let screenMainOffsetsByCol: (number | undefined)[] = []
  let screenHeightsByCol: (number | undefined)[] = []

  if (printPlan) {
    printColumns = buildDayGridPrintColumns(
      printPlan,
      measures.printSegHeightRefMap.current,
    )
  } else {
    const placementMode = resolveDayGridPlacementMode(
      props.dayMaxEvents,
      props.dayMaxEventRows,
    )
    const [maxMainTop, minMainHeight] = computeFgDims(props.cells, measures)
    const screenLayout = placementMode === 'auto'
      ? buildDayGridPixelPlacements(
        fgEventSegs,
        options.eventOrderStrict,
        options.eventSlicing,
        cells.length,
        minMainHeight,
        props.moreLinkHeight,
        levelCapacity,
        measures.sliceHeightRefMap.current,
      )
      : buildDayGridLevelPlacements(
        fgEventSegs,
        computeDayGridDomCandidateMaxLevels(
          placementMode,
          props.dayMaxEvents,
          props.dayMaxEventRows,
          Infinity,
        ),
        computeDayGridMoreLinkTakesLevel(placementMode),
        options.eventOrderStrict,
        options.eventSlicing,
        cells.length,
        measures.sliceHeightRefMap.current,
      )
    screenColumns = screenLayout.columns
    screenSliceCoords = screenLayout.sliceCoords

    if (maxMainTop != null) {
      for (let col = 0; col < cells.length; col++) {
        const cellHeaderHeight = headerHeightRefMap.current.get(cells[col].key)
        const mainOffset = cellHeaderHeight != null
          ? maxMainTop - cellHeaderHeight
          : undefined

        screenMainOffsetsByCol.push(mainOffset)
        screenHeightsByCol.push(
          mainOffset != null
            ? screenColumns[col].contentHeight + mainOffset
            : undefined,
        )
      }
    }
  }

  const highlightSegs = getHighlightSegs(props)
  const fillsByCol: ReactElement[][] = cells.map(() => [])

  const weekNumberNode = (props.showWeekNumbers && !props.cellIsMicro) ? (
    <InlineWeekNumber
      attrs={{
        ...(
          hasNavLink
            ? buildNavLinkAttrs(
              context,
              weekDateMarker,
              'week',
              buildDateStr(context, weekDateMarker, 'week'),
              /* isTabbable = */ false,
            )
            : {}
        ),
        'role': undefined, // HACK: a 'link' role can't be child of a 'row' role
        'aria-hidden': true, // HACK: never part of a11y tree because row already has label and role not allowed
      }}
      renderProps={weekNumberRenderProps}
    />
  ) : null

  appendFillSegs(
    props,
    context,
    fillsByCol,
    props.businessHourSegs,
    'non-business',
    DAY_GRID_NON_BUSINESS_Z_CLASS,
  )
  appendFillSegs(
    props,
    context,
    fillsByCol,
    props.bgEventSegs,
    'bg-event',
    DAY_GRID_BG_EVENT_Z_CLASS,
  )
  appendFillSegs(
    props,
    context,
    fillsByCol,
    highlightSegs,
    'highlight',
    DAY_GRID_HIGHLIGHT_Z_CLASS,
  )

  return {
    weekNumberNode,
    cells: cells.map((cell, col) => {
      const printPopover = printPlan
        ? buildDayGridPopoverSegs(
          printPlan.sourceSegs,
          printPlan.hiddenSlices,
          col,
        )
        : null
      const screenRenderSlices = printPlan ? null : screenColumns![col].renderSlices
      let fg: ReactElement[]

      if (printPlan) {
        fg = renderPrintBandSlots(props, context, printColumns![col], measures.printSegHeightRefMap)
      } else {
        fg = [
          ...renderLevelFgSegs(
            props,
            context,
            screenMainOffsetsByCol[col],
            screenRenderSlices!,
            screenSliceCoords,
            measures.sliceHeightRefMap,
          ),
          ...renderMirrorFgSegs(
            props,
            context,
            col,
            screenMainOffsetsByCol[col],
            screenSliceCoords,
          ),
        ]
      }

      return {
        key: cell.key,
        dateProfile: props.dateProfile,
        todayRange: props.todayRange,
        date: cell.date,
        isMajor: cell.isMajor,
        isDisabled: cell.isDisabled,
        showDayNumber: props.showDayNumbers,
        isNarrow: props.cellIsNarrow,
        isMicro: props.cellIsMicro,
        borderStart: Boolean(col),
        isPrintWeek: props.isPrintWeek,

        // content
        fills: fillsByCol[col],
        segs: printPopover ? printPopover.segs : screenColumns![col].segs,
        hiddenSegs: printPopover ? printPopover.hiddenSegs : screenColumns![col].hiddenSegs,
        fgLiquidHeight: printPlan ? false : screenFgLiquidHeight,
        fg,
        fgIsList: Boolean(screenRenderSlices?.length),
        eventDrag: printPlan ? null : props.eventDrag,
        eventResize: printPlan ? null : props.eventResize,
        eventSelection: props.eventSelection,

        // render hooks
        renderProps: cell.renderProps,
        dateSpanProps: cell.dateSpanProps,
        label: cell.label,
        attrs: cell.attrs,
        className: cell.className,

        // dimensions
        fgHeight: printPlan ? undefined : screenHeightsByCol[col],

        // refs
        headerHeightRef: printPlan ? undefined : headerHeightRefMap.createRef(cell.key),
        mainHeightRef: printPlan ? undefined : mainHeightRefMap.createRef(cell.key),
      }
    }),
  }
}

interface RowMeasures {
  headerHeightRefMap: RefMap<string, number>
  mainHeightRefMap: RefMap<string, number>
  sliceHeightRefMap: RefMap<string, number>
  printSegHeightRefMap: RefMap<string, number> // replaced on leaving print
  createPrintSegHeightRefMap: () => RefMap<string, number>
}

function incrementCounter(n: number): number {
  return n + 1
}

/** Mirrors align with kernel coordinates but bypass admission and measurement. */
function renderMirrorFgSegs(
  props: DayGridRowContentProps,
  context: ViewContext,
  col: number,
  mainOffset: number | undefined,
  sliceCoords: ReadonlyMap<string, number>,
): ReactElement[] {
  const { eventSelection } = props
  const nodes: ReactElement[] = []

  for (const seg of getMirrorSegs(props)) {
    if (seg.start !== col) {
      continue
    }

    const key = getDayGridSegKey(seg)
    const { eventRange } = seg
    const { instanceId } = eventRange.instance
    const top = mainOffset != null
      ? mainOffset + (sliceCoords.get(key) ?? 0)
      : undefined
    const isDragging = Boolean(
      props.eventDrag && props.eventDrag.affectedInstances[instanceId],
    )
    const isResizing = Boolean(
      props.eventResize && props.eventResize.affectedInstances[instanceId],
    )
    const isSelected = instanceId === eventSelection

    nodes.push(
      <MeasuredHeightHarness
        key={`mirror:${key}`}
        attrs={{ 'aria-hidden': true }}
        className={joinClassNames(
          classNames.abs,
          classNames.start0,
          DAY_GRID_INTERACTION_Z_CLASS,
        )}
        style={{
          top,
          width: computeSpanWidth(seg.start, seg.end),
        }}
        heightRef={null}
      >
        {renderEventContent(props, context, seg, eventRange, {
          isDragging,
          isResizing,
          isMirror: true,
          isSelected,
        })}
      </MeasuredHeightHarness>,
    )
  }

  return nodes
}

/** Renders every kernel slice with its own measurement ref. */
function renderLevelFgSegs(
  props: DayGridRowContentProps,
  context: ViewContext,
  mainOffset: number | undefined,
  slices: Slice<DayGridSourceSeg>[],
  sliceCoords: ReadonlyMap<string, number>,
  sliceHeightRefMap: RefMap<string, number>,
): ReactElement[] {
  const { eventSelection } = props
  const nodes: ReactElement[] = []

  for (const slice of slices) {
    const key = getSliceKey(slice)
    const sliceTop = sliceCoords.get(key)
    const { eventRange } = slice.sourceSeg
    const { instanceId } = eventRange.instance
    const top = mainOffset != null && sliceTop != null
      ? mainOffset + sliceTop
      : undefined
    const isDragging = Boolean(
      props.eventDrag && props.eventDrag.affectedInstances[instanceId],
    )
    const isResizing = Boolean(
      props.eventResize && props.eventResize.affectedInstances[instanceId],
    )
    const isInvisible = isDragging || isResizing || top == null
    const isSelected = instanceId === eventSelection

    nodes.push(
      <MeasuredHeightHarness
        key={key}
        attrs={{ role: 'listitem' }}
        className={joinClassNames(
          classNames.abs,
          classNames.start0,
          isSelected ? DAY_GRID_INTERACTION_Z_CLASS : DAY_GRID_EVENT_Z_CLASS,
        )}
        style={{
          visibility: isInvisible ? 'hidden' : undefined,
          top,
          // HACK: a slice with no top is hidden but stays mounted so its height can be measured. Pinning its bottom
          // to the cell's keeps its box from hanging past the last row, which made the grid scroll (#7581)
          bottom: top == null ? 0 : undefined,
          width: computeSpanWidth(slice.start, slice.end),
        }}
        heightRef={sliceHeightRefMap.createRef(key)}
      >
        {renderEventContent(props, context, slice, eventRange, {
          isDragging,
          isResizing,
          isSelected,
        })}
      </MeasuredHeightHarness>,
    )
  }

  return nodes
}

/**
 * The inner event, identical on both placement routes. Only the wrapper
 * around it differs: the screen route positions it, print lets it sit at the
 * static top of its band slot.
*/
function renderEventContent(
  props: DayGridRowContentProps,
  { dateEnv }: ViewContext,
  range: SlicedCoordRange,
  eventRange: EventRangeProps['eventRange'],
  interaction: {
    isDragging?: boolean
    isResizing?: boolean
    isMirror?: boolean
    isSelected?: boolean
  },
): ReactElement {
  // the range's starting cell supplies extra render props
  const cellRenderProps = props.cells[range.start]?.renderProps

  return (
    <DayGridEvent
      eventRange={eventRange}
      daySpan={range.end - range.start}
      isStart={range.isStart}
      isEnd={range.isEnd}
      isDragging={Boolean(interaction.isDragging)}
      isResizing={Boolean(interaction.isResizing)}
      isMirror={Boolean(interaction.isMirror)}
      isSelected={Boolean(interaction.isSelected)}
      isNarrow={props.cellIsNarrow}
      defaultDisplayEventEnd={props.cells.length === 1}
      forcedTimeText={props.cellIsMicro ? '' : undefined}
      renderProps={cellRenderProps}
      {...getEventRangeMeta(eventRange, props.todayRange, dateEnv.zone)}
    />
  )
}

/** Renders aligned print slots with in-flow event wrappers that can paginate with their bands. */
function renderPrintBandSlots(
  props: DayGridRowContentProps,
  context: ViewContext,
  slots: DayGridPrintBandSlot[],
  printSegHeightRefMap: RefMap<string, number>,
): ReactElement[] {
  return slots.map((slot) => {
    const { slice } = slot
    let eventNode: ReactElement | null = null

    if (slice) {
      const sliceKey = getDayGridPrintSliceKey(slice)

      eventNode = (
        <MeasuredHeightHarness
          key={sliceKey}
          className={joinClassNames(
            classNames.rel,
            classNames.flowRoot,
            DAY_GRID_EVENT_Z_CLASS,
          )}
          style={{
            width: computeSpanWidth(slice.start, slice.end),
          }}
          heightRef={printSegHeightRefMap.createRef(sliceKey)}
        >
          {/* print has no interaction state at all */}
          {renderEventContent(props, context, slice, slice.sourceSeg.eventRange, {})}
        </MeasuredHeightHarness>
      )
    }

    return (
      <div
        key={slot.levelIndex}
        className={classNames.breakInsideAvoid}
        style={{ height: slot.thickness }}
      >
        {eventNode}
      </div>
    )
  })
}

function computeSpanWidth(start: number, end: number) {
  const span = end - start
  const percentWidth = `${span * 100}%`

  // Flex cells have uniform inner widths, so spans must add crossed borders.
  const crossedBorderWidth = Math.max(0, span - 1) * COL_BORDER_WIDTH

  return crossedBorderWidth
    ? `calc(${percentWidth} + ${crossedBorderWidth}px)`
    : percentWidth
}

/** Places each fill in its first cell while allowing its wrapper to span subsequent cells. */
function appendFillSegs(
  props: DayGridRowContentProps,
  context: ViewContext,
  fillsByCol: ReactElement[][],
  segs: DayRowEventRangePart[],
  fillType: string,
  zClassName: string,
): void {
  const { todayRange } = props

  for (const seg of segs) {
    fillsByCol[seg.start].push(
      <div
        key={`${fillType}:${buildEventRangeKey(seg.eventRange)}:${seg.start}:${seg.end}`}
        aria-hidden // fills, including bg events, are decorative. hidden from screen readers
        className={joinClassNames(classNames.fillY, classNames.start0, zClassName)}
        style={{
          width: computeSpanWidth(seg.start, seg.end),
        }}
      >
        {fillType === 'bg-event' ?
          <BgEvent
            eventRange={seg.eventRange}
            isStart={seg.isStart}
            isEnd={seg.isEnd}
            isNarrow={props.cellIsNarrow}
            isVertical={false}
            renderProps={props.cells[seg.start]?.renderProps}
            {...getEventRangeMeta(seg.eventRange, todayRange, context.dateEnv.zone)}
          /> : (
            renderFill(fillType, context.options)
          )
        }
      </div>,
    )
  }
}

// Sizing
// -------------------------------------------------------------------------------------------------

function computeFgDims(
  cells: DayTableCell[],
  measures: RowMeasures,
): [maxMainTop: number | undefined, minMainHeight: number | undefined] {
  const headerHeightMap = measures.headerHeightRefMap.current
  const mainHeightMap = measures.mainHeightRefMap.current
  let maxMainTop: number | undefined
  let minMainBottom: number | undefined
  let isComplete = true

  for (const cell of cells) {
    if (cell.isDisabled) {
      continue
    }

    const mainTop = headerHeightMap.get(cell.key)
    const mainHeight = mainHeightMap.get(cell.key)

    if (mainTop == null || mainHeight == null) {
      isComplete = false
    }

    if (mainTop != null) {
      if (maxMainTop === undefined || mainTop > maxMainTop) {
        maxMainTop = mainTop
      }

      if (mainHeight != null) {
        const mainBottom = mainTop + mainHeight

        if (minMainBottom === undefined || mainBottom < minMainBottom) {
          minMainBottom = mainBottom
        }
      }
    }
  }

  return [
    maxMainTop,
    isComplete && minMainBottom != null && maxMainTop != null
      ? minMainBottom - maxMainTop
      : undefined,
  ]
}

/**
 * Grows the row-local DOM candidate frontier from one post-size snapshot.
 * This is the only monotone state auto placement needs: the engine itself
 * consumes exact measurements and never predicts a thickness.
 */
function updateAutoPlacementRatchets(
  props: DayGridRowContentProps,
  measures: RowMeasures,
  levelCapacityRef: { current: number },
): void {
  if (resolveDayGridPlacementMode(
    props.dayMaxEvents,
    props.dayMaxEventRows,
  ) !== 'auto') {
    return
  }

  const [, canvasHeight] = computeFgDims(props.cells, measures)
  if (canvasHeight != null) {
    const smallestSliceHeight = Math.min(...measures.sliceHeightRefMap.current.values())
    levelCapacityRef.current = Math.max(
      levelCapacityRef.current,
      estimateLevelCapacity(canvasHeight, smallestSliceHeight),
    )
  }
}

// Internal Utils
// -------------------------------------------------------------------------------------------------

function getMirrorSegs(props: DayGridRowContentProps): (SlicedCoordRange & EventRangeProps)[] {
  if (props.eventResize && props.eventResize.segs.length) { // messy check
    return props.eventResize.segs
  }

  return []
}

function getHighlightSegs(props: DayGridRowContentProps): (SlicedCoordRange & EventRangeProps)[] {
  if (props.eventDrag && props.eventDrag.segs.length) { // messy check
    return props.eventDrag.segs
  }

  if (props.eventResize && props.eventResize.segs.length) { // messy check
    return props.eventResize.segs
  }

  return props.dateSelectionSegs
}

// the inline week number, with its inlineWeekNumber* render hooks
function InlineWeekNumber(props: { attrs: Record<string, any>, renderProps: InlineWeekNumberInfo }) {
  const options = useViewOptions()
  const renderHookEl = useRenderHookEl({
    classGenerator: options.inlineWeekNumberClass,
    didMount: options.inlineWeekNumberDidMount,
    willUnmount: options.inlineWeekNumberWillUnmount,
    renderProps: props.renderProps,
  })

  return (
    <CustomContent<InlineWeekNumberInfo>
      tag="div"
      attrs={props.attrs}
      className={joinClassNames(DAY_GRID_EVENT_Z_CLASS, renderHookEl.className)}
      elRef={renderHookEl.ref}
      renderProps={props.renderProps}
      generatorName="inlineWeekNumberContent"
      generator={options.inlineWeekNumberContent}
      fallback={renderText}
    />
  )
}

function buildWeekNumberRenderProps(
  weekDateMarker: PlainMs,
  context: ViewContext,
  isNarrow: boolean,
  hasNavLink: boolean,
): InlineWeekNumberInfo {
  const { dateEnv, options } = context
  const weekNum = dateEnv.computeWeekNumber(weekDateMarker)
  const weekNumTextParts = dateEnv.formatToParts(
    weekDateMarker,
    options.weekNumberFormat || DEFAULT_WEEK_NUM_FORMAT,
  )
  const weekNumText = joinDateTimeFormatParts(weekNumTextParts)
  const weekDateZoned = dateEnv.toDate(weekDateMarker)
  return {
    num: weekNum,
    text: weekNumText,
    textParts: weekNumTextParts,
    date: weekDateZoned,
    isNarrow,
    hasNavLink,
  }
}
