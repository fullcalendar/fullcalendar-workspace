import {
  createViewComponent,
  memoize,
  greatestDurationDenominator,
  isArraysEqual,
  ScrollerInterface,
  useInitialScroll,
  useLatest,
  useMeasuredState,
  useNow,
  useReportedSize,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildResourceHierarchy, GenericNode, GroupNode, ResourceNode } from '../../resource/resource-hierarchy'
import { filterResourceStore } from '../../resource/resource-filtering'
import { ResourceSplitter } from '../../resource/ResourceSplitter'
import { ResourceViewProps } from '../../resource/view-props'
import { buildTimelineDateProfile } from '../../timeline/timeline-date-profile'
import { clampScrollX, computeSlotWidth, computeTimelineScrollX, timeToScrollX } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { TimelineLaneSlicer } from '../../timeline/TimelineLaneSlicer'
import { DimConfig, parseDimConfig, pixelizeDimConfigs, resizeSiblingDimConfig, SiblingDimConfig } from '@full-ui/headless-grid'
import { EntityScroll, ResourceTimelineLayoutNormal } from './ResourceTimelineLayoutNormal'
import { ResourceTimelineLayoutPrint } from './ResourceTimelineLayoutPrint'
import { parseDimOption, processColOptions } from '../col-options'
import type { CssDimValue, Duration } from '@fullcalendar/preact/public-api'
import { ResourceExpander } from './spreadsheet/ResourceExpander'

const MIN_RESOURCE_AREA_WIDTH = 30 // definitely bigger than scrollbars
export const DEFAULT_RESOURCE_COLUMNS_WIDTH = '30%'

// memoized on its props, and marked as a view (see createViewComponent)
export const ResourceTimelineView = createViewComponent(ResourceTimelineViewBody)

function ResourceTimelineViewBody(props: ResourceViewProps) {
  const context = useViewContext()
  const { dateProfile } = props
  const { options } = context

  const [colWidthOverrides, setColWidthOverrides] = useState<SiblingDimConfig[] | undefined>(undefined)
  const [spreadsheetClientWidth, handleSpreadsheetClientWidth] = useMeasuredState() // pixel-width of scroll inner area
  const [timeClientWidth, handleTimeClientWidth] = useMeasuredState()
  const [slotInnerWidth, handleSlotInnerWidth] = useMeasuredState()
  const [expanderWidth, setExpanderWidth] = useState<number | undefined>(undefined)

  // kept here because print replaces the layout
  const entityScrollRef = useRef<EntityScroll>({}) // updated in place by the layout
  const spreadsheetResizedWidthConfigRef = useRef<DimConfig | null>(null)

  /* date */

  const tDateProfile = useMemo(
    () => buildTimelineDateProfile(
      dateProfile,
      context.dateEnv,
      options,
      context.dateProfileGenerator,
    ),
    [dateProfile, context.dateEnv, options, context.dateProfileGenerator],
  )
  const { unit: timerUnit, value: timeUnitValue } = greatestDurationDenominator(tDateProfile.slotDuration)
  const { nowDate, todayRange, nowMs } = useNow(timerUnit, timeUnitValue)

  /* table settings */

  const {
    groupSpecs,
    groupRowDepth,
    orderSpecs,
    colSpecs,
    groupColCnt,
    colWidthConfigs: initialColWidthConfigs,
    superHeaderRendering,
  } = useMemo(() => processColOptions(options), [options])

  // parsed only when no dragged width overrides it, so an invalid value warns only when it's used.
  // memoized, so it warns once per value
  const [parseResourceColumnsWidth] = useState(() => memoize(_parseResourceColumnsWidth))
  const spreadsheetWidthConfig = spreadsheetResizedWidthConfigRef.current ??
    parseResourceColumnsWidth(options.resourceColumnsWidth)

  /* spreadsheet col widths */

  const spreadsheetColWidthConfigs = colWidthOverrides || initialColWidthConfigs
  const [spreadsheetColWidths, spreadsheetCanvasWidth] = spreadsheetClientWidth != null
    ? pixelizeDimConfigs(spreadsheetColWidthConfigs, spreadsheetClientWidth)
    : [undefined, undefined]

  /* table hierarchy */

  const resourceStore = useMemo(
    () => filterResourceStore(
      props.resourceStore,
      options.filterResourcesWithEvents,
      props.rawEventStore,
      dateProfile.activeRange,
    ),
    [props.resourceStore, options.filterResourcesWithEvents, props.rawEventStore, dateProfile.activeRange],
  )
  const resourceHierarchy = useMemo(
    () => buildResourceHierarchy(
      resourceStore,
      orderSpecs,
      groupSpecs,
      groupRowDepth,
    ),
    [resourceStore, orderSpecs, groupSpecs, groupRowDepth],
  )
  const hasNesting = useMemo(() => computeHasNesting(resourceHierarchy), [resourceHierarchy])

  /* table positions */

  const [timeCanvasWidth, slotWidth, slotLiquid] = useMemo(
    () => computeSlotWidth(
      tDateProfile.slotCnt,
      tDateProfile.slotsPerLabel,
      options.slotMinWidth,
      slotInnerWidth, // is ACTUALLY the last-level label width. rename?
      timeClientWidth,
    ),
    [tDateProfile.slotCnt, tDateProfile.slotsPerLabel, options.slotMinWidth, slotInnerWidth, timeClientWidth],
  )

  /* time scroll */

  // kept here because print replaces the layout. the layout records scrolls into it
  const timeScrollerRef = useRef<ScrollerInterface | null>(null)
  // with the estimated slot width until measured, as the layout's slot virtualizer. When the canvas fits
  // without scrolling, scrollTo() is a no-op, so an uncapped target would make the virtualizer skip the
  // leading slots (#8093)
  const maxHScroll = timeClientWidth != null
    ? Math.max(0, tDateProfile.slotCnt * (slotWidth ?? ESTIMATED_SLOT_WIDTH) - timeClientWidth)
    : undefined
  const timeScroll = useInitialScroll<Duration>({
    scrollerRef: timeScrollerRef,
    isEnabled: !props.forPrint,
    createInitial: () => options.scrollTime,
    resetKey: dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project: (time) => ({
      x: timeToScrollX(time, context.dateEnv, dateProfile, tDateProfile, slotWidth ?? ESTIMATED_SLOT_WIDTH),
    }),
    clamp: (coords) => ({ x: clampScrollX(coords.x, maxHScroll) }),
    isUserScroll: (isDevice) => isDevice,
    readPosition: (scroller) => ({ x: scroller.x }),
  })

  useLayoutEffect(() => {
    timeScroll.handleGeometry()
  }, [dateProfile, slotWidth, timeCanvasWidth, maxHScroll])

  const { emitter } = context
  useLayoutEffect(() => {
    emitter.on('_timeScrollRequest', timeScroll.scrollToLogical)

    return () => {
      emitter.off('_timeScrollRequest', timeScroll.scrollToLogical)
    }
  }, [emitter])

  /* event display */

  const [resourceSplitter] = useState(() => new ResourceSplitter())
  const [bgSlicer] = useState(() => new TimelineLaneSlicer())
  const splitProps = resourceSplitter.splitProps({ ...props, resourceStore })
  const bgLaneProps = splitProps['']
  const bgSlicedProps = bgSlicer.sliceProps(
    bgLaneProps,
    tDateProfile.isTimeScale ? null : options.nextDayThreshold,
    context,
    dateProfile,
    context.dateProfileGenerator,
    tDateProfile,
    context.dateEnv,
  )

  /* business hour display */

  const hasResourceBusinessHours = useMemo(
    () => computeHasResourceBusinessHours(resourceHierarchy),
    [resourceHierarchy],
  )
  const fallbackBusinessHours = hasResourceBusinessHours ? props.businessHours : null

  /* handlers */

  const latestRef = useLatest({ spreadsheetColWidthConfigs, spreadsheetColWidths, spreadsheetClientWidth })
  const [handlers] = useState(() => ({
    handleColResize(colIndex: number, newWidth: number) {
      const { spreadsheetColWidthConfigs, spreadsheetColWidths, spreadsheetClientWidth } = latestRef.current
      const newOverrides = resizeSiblingDimConfig(
        spreadsheetColWidthConfigs,
        spreadsheetColWidths,
        spreadsheetClientWidth,
        colIndex,
        newWidth,
      )

      setColWidthOverrides((prev) => (prev && isArraysEqual(prev, newOverrides)) ? prev : newOverrides)
    },
  }))
  const handleExpanderEl = useReportedSize({
    watchWidth: true,
    onSize(width) {
      setExpanderWidth(width)
    },
  })

  const baseProps = {
    className: props.className,
    tDateProfile,
    dateProfile,
    resourceHierarchy,
    resourceEntityExpansions: props.resourceEntityExpansions,
    hasNesting,
    nowDate,
    nowMs,
    todayRange,
    colSpecs,
    groupColCnt,
    superHeaderRendering,
    splitProps,
    bgSlicedProps,
    slotWidth,
    timeCanvasWidth,
    spreadsheetColWidths,
  }

  // where the screen was scrolled to. a reset this render causes isn't applied until its effects
  function computePrintTimeCanvasClipStart(): number {
    const target = (options.scrollTimeReset && timeScroll.isResetPending(dateProfile))
      ? { logical: options.scrollTime }
      : timeScroll.getTarget()

    return computeTimelineScrollX(
      target,
      context.dateEnv,
      dateProfile,
      tDateProfile,
      slotWidth ?? ESTIMATED_SLOT_WIDTH,
      maxHScroll,
    ) ?? 0
  }

  return (
    <>
      {props.forPrint ? (
        <ResourceTimelineLayoutPrint
          {...baseProps}
          hasResourceBusinessHours={hasResourceBusinessHours}
          spreadsheetWidthConfig={spreadsheetWidthConfig}
          timeCanvasClipStart={computePrintTimeCanvasClipStart() /* for simulating horizontal scroll */}
          indentWidth={expanderWidth}
        />
      ) : (
        <ResourceTimelineLayoutNormal
          {...baseProps}
          labelId={props.labelId}
          labelStr={props.labelStr}
          eventSelection={props.eventSelection}
          hasResourceBusinessHours={hasResourceBusinessHours}
          fallbackBusinessHours={fallbackBusinessHours}
          slotLiquid={slotLiquid}
          timeClientWidthRef={handleTimeClientWidth}
          slotInnerWidthRef={handleSlotInnerWidth}
          initialSpreadsheetWidthConfig={spreadsheetWidthConfig}
          spreadsheetCanvasWidth={spreadsheetCanvasWidth}
          timeScroll={timeScroll}
          timeScrollerRef={timeScrollerRef}
          maxHScroll={maxHScroll}
          entityScrollRef={entityScrollRef}

          // refs
          spreadsheetResizedWidthConfigRef={spreadsheetResizedWidthConfigRef}
          spreadsheetClientWidthRef={handleSpreadsheetClientWidth} // for pixel value

          // handlers
          onColResize={handlers.handleColResize}
          indentWidth={expanderWidth}
        />
      )}
      <ResourceExpander // for probing size
        isExpanded
        elRef={handleExpanderEl}
        className={classNames.offscreen}
      />
    </>
  )
}

function computeHasResourceBusinessHours(resourceHierarchy: GenericNode[]): boolean {
  for (const node of resourceHierarchy) {
    if (
      ((node as ResourceNode).resourceFields && (node as ResourceNode).entity.businessHours) ||
        computeHasResourceBusinessHours(node.children)
    ) {
      return true
    }
  }

  return false
}

function computeHasNesting(resourceHierarchy: GenericNode[]): boolean {
  for (const node of resourceHierarchy) {
    if (
      (node.children.length && !(node as GroupNode).pooledHeight) || // has children, but NOT a col-spanning group
        computeHasNesting(node.children)
    ) {
      return true
    }
  }

  return false
}

/*
An invalid value gets the default, instead of failing to render
*/
function _parseResourceColumnsWidth(input: CssDimValue): DimConfig {
  return parseDimOption(
    input,
    MIN_RESOURCE_AREA_WIDTH,
    'option `resourceColumnsWidth`',
    `Using ${DEFAULT_RESOURCE_COLUMNS_WIDTH}.`,
  ) ?? parseDimConfig(DEFAULT_RESOURCE_COLUMNS_WIDTH, MIN_RESOURCE_AREA_WIDTH)!
}
