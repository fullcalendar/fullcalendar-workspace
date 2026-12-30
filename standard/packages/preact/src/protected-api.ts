
export { CalendarListeners, CalendarListenersRefined, ViewOptionsRefined } from './options/options'
export { Identity, identity, refineProps } from './options/refine'
export { Dictionary, keepEqualValues, isItemEqual } from './util/object'

export type { EventDef, EventDefHash } from './events/event-def'
export type { EventInstanceHash } from './events/event-instance'
export { getEventDates } from './events/event-instance'
export type { DateValue, DateValueRange, ZonedRange } from './datelib/date-value'
export { toPlainRange, toZonedRange } from './datelib/date-value'
export type { TimeZone } from './datelib/time-zone'
export type { EventRefined } from './events/event-parse'
export { parseBusinessHours } from './events/business-hours'

export type { OrderSpec } from './util/field-specs'
export { parseFieldSpecs, compareByFieldSpecs, flexibleCompare } from './util/field-specs'
export { guid } from './util/misc'
export type { Source } from './data-sources/source'
export type { Entry } from './data-sources/reconcile'
export { reconcileList } from './data-sources/reconcile'
export { getContextParseInputs } from './events/event-entries'
export { normalizeSourceInput, buildSource, startFetch, receiveFetch } from './data-sources/source'
export { computeViewBorderless } from './views/view-borderless'
export { warn } from './util/warn'
export { findWeekdayText, findDayNumberText, findMonthText } from './util/date-format'
export { whenSettled } from './util/settle'

export {
  computeVisibleDayRange,
} from './util/date'

export {
  removeExact,
  isArraysEqual,
} from './util/array'

export { memoize } from './util/memoize'

export {
  getRectCenter,
} from './util/geom'

export {
  mapHash, filterHash, isPropsEqualShallow,
} from './util/object'

export {
  joinFuncishClassNames,
  mergeContentInjectors,
  mergeLifecycleCallbacks,
  mergeCalendarOptions,
  mergeViewOptionsMap,
} from './options/merge'

export {
  computeElIsRtl,
  applyStyleProp,
} from './util/dom-manip'

export type { EventStore } from './events/event-store'
export {
  mergeEventStores, createEmptyEventStore,
} from './events/event-store'
export type { EventUiHash, EventUiBases, EventUi } from './events/event-ui'
export { combineEventUis, createEventUi, buildSectionEventUiBases } from './events/event-ui'
export { getDateMeta, DateMeta } from './date-profile/date-meta'
export {
  watchWidth,
  watchHeight,
  afterSize,
} from './layout/resize-observer'
export { debounce } from './util/debounce'

export { buildNavLinkAttrs } from './views/nav-link'

export {
  computeInnerRect,
  computeEdges,
} from './util/dom-geom'

export { unpromisify } from './util/promise'

export { Emitter } from './util/Emitter'
export type { ViewContext } from './context/ViewContext'
export type { SlicedEventInteraction } from './interactions/event-interaction-state'
export type { CalendarData } from './store/data-types'
export { createCalendarStore } from './store/CalendarStore'
export type { CalendarStore, CalendarStoreConfig, CalendarStoreChange, CalendarStoreListener } from './store/CalendarStore'
export type { ViewProps } from './views/view-props'

export type { DateProfile } from './date-profile/DateProfileGenerator'
export { DateProfileGenerator, computeMajorUnit, isMajorUnit } from './date-profile/DateProfileGenerator'
export type { DateSpan } from './events/date-span'

// Shared seg-placement engine. Only what premium Timeline consumes is exposed.
export type {
  HiddenSliceGroup,
  Slice,
  SourceSeg,
} from './seg-placement/kernel'
export {
  buildLevelLimitedLayout,
  computeLateralSpanBottom,
  getSliceKey,
  groupLaterallyIntersecting,
  sortByAxisOrder,
} from './seg-placement/kernel'
export type {
  PrintCandidatePlan,
  PrintEventBand,
  PrintMoreLinkBand,
} from './seg-placement/print'
export {
  buildPrintEventBands,
  planPrintDomCandidates,
  buildPrintMoreLinkBand,
} from './seg-placement/print'
export type { PointerDragEvent } from './interactions/pointer-types'
export type { Hit } from './interactions/hit'
export type { HitTarget } from './interactions/hit-target'
export type { HitSource } from './interactions/useHitTarget'
export { useHitTarget } from './interactions/useHitTarget'
export { useHitComboRule } from './interactions/useHitComboRule'
export { useViewContext } from './context/useViewContext'
export { useDateEnv, useViewOptions } from './context/useGranularContexts'
export { useIsomorphicLayoutEffect } from './hooks/useIsomorphicLayoutEffect'
export { useLatest } from './hooks/useLatest'
export { useStableCallback } from './hooks/useStableCallback'
export { useMeasuredState } from './layout/useMeasuredState'
export { useAfterSize } from './layout/useAfterSize'
export type { NowTimerRunnerOutput as Now } from './now/NowTimerRunner'
export { useNow } from './now/useNow'
export type { ReportedSizeInput } from './layout/useReportedSize'
export { useReportedSize } from './layout/useReportedSize'
export type { RenderHookElInput, RenderHookEl } from './render-hook/useRenderHookEl'
export { useRenderHookEl } from './render-hook/useRenderHookEl'
export type { CustomContentProps } from './render-hook/CustomContent'
export { CustomContent, hasCustomRenderingHandler } from './render-hook/CustomContent'
export { ElementDragging } from './interactions/ElementDragging'

export { config } from './plugins/global-config'

export type { ViewPropsTransformer } from './plugins/plugin-types'
export type { Action } from './store/actions'
export type { CalendarContext } from './context/CalendarContext'
export type { CalendarContentProps } from './calendar/CalendarInner'
export { CalendarInner } from './calendar/CalendarInner'

export type { EventInteractionState } from './interactions/event-interaction-state'
export { sortEventSegs, buildEventRangeKey, sliceEventStore, EventRangeProps } from './event-segs/event-ranges' // sliceEventStore: for the timeline, and the day-table specs' oracle
export { getEventRangeMeta, MinimalEventProps } from './events/components/event-display-info'
export { getElEventRange } from './events/components/el-event-range'

export type { DayTableCell, DayGridRange } from './day-table/day-grid-range'
export { buildDayGridRanges } from './day-table/day-grid-range'
export type { DayCol } from './day-table/model'

// the day-table pipeline (DayGrid, TimeGrid, MultiMonth, the resource views)
export type { DaySeries } from './day-table/day-series'
export { buildDaySeries } from './day-table/day-series'
export type { DayTableModel } from './day-table/model'
export type { DayTableLane } from './day-table/lanes'
export {
  DAY_GRID_LANE, TIME_GRID_ALL_DAY_LANE, TIME_GRID_TIMED_LANE, isDefInLane, isSpanInLane,
} from './day-table/lanes'
export type { DayTableRange, DayTableSeg } from './day-table/slice-ranges'
export {
  sliceDayTableEvents, sliceDayTableBusinessHours, sliceDayTableDateSelection, sliceDayTableInteraction,
  sliceRangeToCoords,
} from './day-table/slice-ranges'
export { sliceDayTableNowIndicator } from './day-table/now-indicator'
export { isSegsEqual } from './day-table/useDayTableSegs'
export { createEventRangeReuse } from './day-table/range-reuse'
export { useTimeGridModel, buildDayGridModel } from './day-table/useDayTableModel'


export type { SliceableProps, SlicedProps, SplittableProps } from './event-segs/slicing'
export {
  sliceEventRangesToSegs, buildBusinessHourRanges, sliceDateSpanToSegs, buildFraming,
  computeActiveRange,
} from './event-segs/slicing'

export type { EventMutation } from './events/event-mutation'
export type { Constraint } from './validation/constraint'
export { isPropsValid } from './validation/validation'

export { requestJson } from './util/requestJson'
export { fracToCssDim } from './util/html'

export { setRef, memoWithEquality } from './util/vdom'
export { createViewComponent } from './views/view-config' // a view's component from its body
export { toMarkerDateProfile } from './views/view-props' // a custom view's date profile, with markers
export { createDelayedRunner, type DelayedRunner } from './util/DelayedRunner'

export {
  getFooterScrollbarSticky,
  getTableHeaderSticky,
  getIsHeightAuto,
} from './scrollgrid/layout-options'

// new
export { Scroller } from './scrollgrid/Scroller'
export { ScrollerInterface } from './scrollgrid/scroller-types'
export { useInitialScroll } from './scrollgrid/useInitialScroll'
export type { ScrollTarget, InitialScroll } from './scrollgrid/useInitialScroll'
export type { ScrollCoords } from './scrollgrid/scroller-types'
export { createGridScroller, type GridScroller } from './scrollgrid/grid-scroller'
export { KeyboardGridContext } from './context/keyboard-grid'
export { Grid, type GridHandle, type Layout as GridLayout, type ColumnGroup as GridColumnGroup, type RowLane as GridRowLane, type Surface as GridSurface, type Tier as GridTier, type TreeCell as GridTreeCell } from './fullgrid'

export { RefMap } from './util/RefMap'
export { computeScale } from './day-table/grid-positions'

export type {
  ContentGenerator, DidMountHandler, WillUnmountHandler, MountInfo,
} from './render-hook/render-hook-types'
export {
  refineClassName,
  refineClassNameGenerator,
} from './render-hook/render-hook-types'
export { ForegroundEvent } from './events/components/ForegroundEvent'
export { rowEventVariant } from './events/components/event-variants'
export type { EventProps, ForegroundEventProps, EventVariant } from './events/components/ForegroundEvent'
export { NowIndicatorHeaderContainer } from './now-indicator/NowIndicatorHeaderContainer'
export { NowIndicatorLineContainer } from './now-indicator/NowIndicatorLineContainer'
export { NowIndicatorDot } from './now-indicator/NowIndicatorDot'

export { renderFill, BgEvent } from './events/components/BgEvent'
export { MoreLinkContainer } from './more-link/MoreLinkContainer'
export { MeasuredHeightHarness } from './layout/MeasuredHeightHarness'

export { ViewContainer } from './views/ViewContainer'

export { CalendarApiImpl } from './api/CalendarApiImpl'
export { EventImpl, getEventApi, buildEventApis } from './api/EventImpl'
export { LiveApi, LiveApis, getRevision } from './api/live-api'

export { CalendarMediaRoot, computeRootClassName } from './calendar/CalendarMediaRoot'
export { RenderId } from './render-hook/RenderId'

export { generateClassName } from './render-hook/render-hook-types'
export type { CustomRendering } from './render-hook/CustomRenderingStore'
export { CustomRenderingStore } from './render-hook/CustomRenderingStore'

export { CoordRange, SlicedCoordRange } from './event-segs/coord-range'


export { createFormatter } from './datelib/formatting'

export type { DateRange, DayRange } from './datelib/date-range'
export type { PlainMs, DayMarker } from './datelib/marker'
export type { DateFormatter } from './datelib/formatting-interface'
export { rangeContainsMarker, intersectRanges, rangesEqual, rangesIntersect } from './datelib/date-range'
export {
  addDays, startOfDay, addMs, diffWholeDays, isValidDate,
  markerKey, dayOfWeek,
} from './datelib/marker'
export {
  createDuration, asCleanDays, multiplyDuration, asRoughMinutes, asRoughSeconds, asRoughMs,
  wholeDivideDurations, greatestDurationDenominator,
} from './datelib/duration'
export { DateEnv } from './datelib/env'
export type { ZonedMs } from './datelib/time-zone'
export { formatDayString, joinDateTimeFormatParts } from './datelib/formatting-utils'
export { padStart, isInt } from './datelib/utils'

export { TimeGridRange, organizeSegsByCol } from './day-table/time-grid-range'
export { TimeGridLayout } from './timegrid/components/TimeGridLayout'
export type { TimedSegs, TimedSegsByCol } from './timegrid/components/useTimedSegsByCol'
export { useTimedSegsByCol } from './timegrid/components/useTimedSegsByCol'

export {
  CellRenderConfig,
  CellDataConfig,
  RowConfig,
  buildDateRowConfig,
  buildDateRenderConfig,
  buildDateDataConfigs,
} from './day-table/header-tier'
export { DayGridLayout } from './daygrid/components/DayGridLayout'
export type { DayGridViewData } from './daygrid/components/useDayGridViewData'
export { useDayGridViewData, useDayHeaderFormatter } from './daygrid/components/useDayGridViewData'

export { computeTimeGridPrintMode } from './timegrid/print-mode'
