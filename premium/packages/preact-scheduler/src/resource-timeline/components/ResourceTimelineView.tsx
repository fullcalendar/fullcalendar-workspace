import {
  createViewComponent,
  memoize,
  greatestDurationDenominator,
  isArraysEqual,
  useLatest,
  useMeasuredState,
  useNow,
  useReportedSize,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { useMemo, useRef, useState } from 'react'
import { buildResourceHierarchy, GenericNode, ResourceNode } from '../../resource/resource-hierarchy'
import { filterResourceStore } from '../../resource/resource-filtering'
import { ResourceSplitter } from '../../resource/ResourceSplitter'
import { ResourceViewProps } from '../../resource/view-props'
import { buildTimelineDateProfile } from '../../timeline/timeline-date-profile'
import { computeSlotMinWidth, computeSlotWidth } from '../../timeline/timeline-positioning'
import { ESTIMATED_SLOT_WIDTH } from '../../timeline/slot-estimate'
import { TimelineLaneSlicer } from '../../timeline/TimelineLaneSlicer'
import { useTimelineScroll } from '../../timeline/useTimelineScroll'
import { DimConfig, parseDimConfig, pixelizeDimConfigs, resizeSiblingDimConfig, SiblingDimConfig } from '../col-positioning'
import { ResourceTimelineLayout } from './ResourceTimelineLayout'
import { parseDimOption, processColOptions } from '../col-options'
import type { CssDimValue } from '@fullcalendar/preact/public-api'
import { ResourceExpander } from './spreadsheet/ResourceExpander'

const MIN_RESOURCE_AREA_WIDTH = 30 // definitely bigger than scrollbars
export const DEFAULT_RESOURCE_COLUMNS_WIDTH = '30%'

interface ColWidthOverrides {
  colsKey: string
  configs: SiblingDimConfig[]
}

// memoized on its props, and marked as a view (see createViewComponent)
export const ResourceTimelineView = createViewComponent(ResourceTimelineViewBody)

function ResourceTimelineViewBody(props: ResourceViewProps) {
  const context = useViewContext()
  const { dateProfile } = props
  const { options } = context
  const { zone } = context.dateEnv

  const [colWidthOverrides, setColWidthOverrides] = useState<ColWidthOverrides | undefined>(undefined)
  const [spreadsheetClientWidth, handleSpreadsheetClientWidth] = useMeasuredState() // pixel-width of scroll inner area
  const [timeClientWidth, handleTimeClientWidth] = useMeasuredState()
  const [slotInnerWidth, handleSlotInnerWidth] = useMeasuredState()
  const [expanderWidth, setExpanderWidth] = useState<number | undefined>(undefined)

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

  // dragged widths are only for the columns they were dragged among. a column without a field is told by
  // its text and width. not by its functions, which can be new ones on every render
  const colsKey = useMemo(
    () => JSON.stringify(colSpecs.map(({ field, headerContent, width }, i) => [
      field, i < groupColCnt, typeof headerContent === 'string' ? headerContent : undefined, width,
    ])),
    [colSpecs, groupColCnt],
  )
  const spreadsheetColWidthConfigs = colWidthOverrides?.colsKey === colsKey
    ? colWidthOverrides.configs
    : initialColWidthConfigs
  const [spreadsheetColWidths] = spreadsheetClientWidth != null
    ? pixelizeDimConfigs(spreadsheetColWidthConfigs, spreadsheetClientWidth)
    : [undefined]

  /* table hierarchy */

  const resourceStore = useMemo(
    () => filterResourceStore(
      props.resourceStore,
      options.filterResourcesWithEvents,
      props.rawEventStore,
      dateProfile.activeRange,
      zone,
    ),
    [props.resourceStore, options.filterResourcesWithEvents, props.rawEventStore, dateProfile.activeRange, zone],
  )
  const resourceHierarchy = useMemo(
    () => buildResourceHierarchy(resourceStore, orderSpecs, groupSpecs),
    [resourceStore, orderSpecs, groupSpecs],
  )
  /* table positions */

  const [, slotWidth, slotLiquid] = useMemo(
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

  const timeScroll = useTimelineScroll({
    dateProfile,
    tDateProfile,
    slotWidth: slotWidth ?? ESTIMATED_SLOT_WIDTH, // as the layout's slots
    clientWidth: timeClientWidth,
    forPrint: props.forPrint,
  })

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

  const latestRef = useLatest({ colsKey, spreadsheetColWidthConfigs, spreadsheetColWidths, spreadsheetClientWidth })
  const [handlers] = useState(() => ({
    handleColResize(colIndex: number, newWidth: number) {
      const { colsKey, spreadsheetColWidthConfigs, spreadsheetColWidths, spreadsheetClientWidth } = latestRef.current
      const configs = resizeSiblingDimConfig(
        spreadsheetColWidthConfigs,
        spreadsheetColWidths,
        spreadsheetClientWidth,
        colIndex,
        newWidth,
      )

      setColWidthOverrides((prev) => (
        prev?.colsKey === colsKey && isArraysEqual(prev.configs, configs) ? prev : { colsKey, configs }
      ))
    },
  }))
  const handleExpanderEl = useReportedSize({
    watchWidth: true,
    onSize(width) {
      setExpanderWidth(width)
    },
  })

  return (
    <>
      <ResourceTimelineLayout
        className={props.className}
        labelId={props.labelId}
        labelStr={props.labelStr}
        forPrint={props.forPrint}

        tDateProfile={tDateProfile}
        dateProfile={dateProfile}
        nowDate={nowDate}
        nowMs={nowMs}
        todayRange={todayRange}

        // resources
        resourceHierarchy={resourceHierarchy}
        resourceEntityExpansions={props.resourceEntityExpansions}
        colSpecs={colSpecs}
        groupColCnt={groupColCnt}
        superHeaderRendering={superHeaderRendering}

        // events
        splitProps={splitProps}
        bgSlicedProps={bgSlicedProps}
        fallbackBusinessHours={fallbackBusinessHours}

        // resource area
        spreadsheetWidthConfig={spreadsheetWidthConfig}
        spreadsheetResizedWidthConfigRef={spreadsheetResizedWidthConfigRef}
        spreadsheetColWidthConfigs={spreadsheetColWidthConfigs}
        spreadsheetColWidths={spreadsheetColWidths}
        indentWidth={expanderWidth}
        onColResize={handlers.handleColResize}

        // time area
        slotWidth={slotWidth}
        slotMinWidth={computeSlotMinWidth(tDateProfile.slotsPerLabel, options.slotMinWidth, slotInnerWidth)}
        slotLiquid={slotLiquid}
        printScrollX={props.forPrint ? timeScroll.getPrintX() : 0}

        // measurements and scroll
        spreadsheetClientWidthRef={handleSpreadsheetClientWidth} // for pixel value
        timeClientWidthRef={handleTimeClientWidth}
        slotInnerWidthRef={handleSlotInnerWidth}
        onGrid={timeScroll.handleGrid}
        onRange={timeScroll.handleRange}
      />
      <ResourceExpander // for probing size
        expanded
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
