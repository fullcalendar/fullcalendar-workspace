import {
  createViewComponent,
  DayGridRange,
  TIME_GRID_ALL_DAY_LANE,
  TIME_GRID_TIMED_LANE,
  TimeGridLayout,
  TimeGridRange,
  computeTimeGridPrintMode,
  useHitComboRule,
  useNow,
  useTimedSegsByCol,
  useTimeGridModel,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import { useMemo } from 'react'
import { useResourceHeaderTiers } from '../../resource-day-table/header-tier'
import { ResourceViewProps } from '../../resource/view-props'
import { computeHasEventsByDate } from '../../resource/resource-filtering'
import {
  buildResourceDayTable,
  isResourceHitComboAllowed,
} from '../../resource-day-table/model'
import {
  resolveLaneEventSelection, useResourceDayTableSegs, useResourceNowIndicatorSegsByCol,
} from '../../resource-day-table/slicing'
import { useDayTableResources } from '../../resource-day-table/useDayTableResources'

// memoized on its props, and marked as a view (see createViewComponent)
export const ResourceTimeGridView = createViewComponent(ResourceTimeGridViewBody)

function ResourceTimeGridViewBody(props: ResourceViewProps) {
  const context = useViewContext()
  const { options } = context
  const { zone } = context.dateEnv
  const { dateProfile } = props
  const plainModel = useTimeGridModel(dateProfile)
  const { dayCols } = plainModel
  const { nowDate, nowMs, todayRange } = useNow(options.nowIndicator ? 'minute' : 'day', undefined, true)

  const { resourceStore, resources } = useDayTableResources(props, dateProfile.activeDayRange)

  // an event must intersect a column's rendered range to earn a column there
  const isFilteredByDate = options.filterResourcesWithEvents && dayCols.length > 1
  const hasEventsByDate = useMemo(
    () => isFilteredByDate
      ? computeHasEventsByDate(props.rawEventStore, resourceStore, dayCols, zone)
      : null,
    [isFilteredByDate, props.rawEventStore, resourceStore, dayCols, zone],
  )

  const { datesAboveResources } = options
  const model = useMemo(
    () => buildResourceDayTable(plainModel, resources, datesAboveResources, hasEventsByDate, context),
    [plainModel, resources, datesAboveResources, hasEventsByDate, context],
  )
  const { colCount } = model

  const allDayProps = useResourceDayTableSegs<DayGridRange>(
    props,
    model,
    TIME_GRID_ALL_DAY_LANE,
    dateProfile,
    options.nextDayThreshold,
    context,
  )
  const timedProps = useResourceDayTableSegs<TimeGridRange>(
    props,
    model,
    TIME_GRID_TIMED_LANE,
    dateProfile,
    null,
    context,
  )
  const timedSegsByCol = useTimedSegsByCol(timedProps, colCount)
  const nowIndicatorSegsByCol = useResourceNowIndicatorSegsByCol(
    nowDate,
    model,
    dateProfile,
    datesAboveResources,
    !props.forPrint && Boolean(options.nowIndicator),
  )

  const datesRepDistinctDays = true
  const isStack = computeTimeGridPrintMode(props.forPrint, options.eventPrintLayout) === 'stack'
  const blankRenderProps = useMemo(() => buildBlankDayLaneProps(isStack), [isStack])
  const headerTiers = useResourceHeaderTiers(
    model,
    datesRepDistinctDays,
    dateProfile,
    todayRange,
    options.dayLaneClass,
    blankRenderProps,
  )

  useHitComboRule((hit0, hit1) => (
    isResourceHitComboAllowed(hit0, hit1, model.dayCols.length === 1)
  ))

  // the all-day lane's needs a participating resource (or none). the timed lane's only the lane
  const eventSelection = allDayProps.eventSelection ||
    resolveLaneEventSelection(props.eventSelection, props.eventStore, TIME_GRID_TIMED_LANE)

  return (
    <TimeGridLayout
      labelId={props.labelId}
      labelStr={props.labelStr}

      dateProfile={dateProfile}
      nowDate={nowDate}
      nowMs={nowMs}
      todayRange={todayRange}
      cells={model.cols}
      forPrint={props.forPrint}
      className={props.className}

      // header content
      headerTiers={headerTiers}

      // all-day content
      fgEventSegs={allDayProps.fgEventSegs}
      bgEventSegs={allDayProps.bgEventSegs}
      businessHourSegs={allDayProps.businessHourSegs}
      dateSelectionSegs={allDayProps.dateSelectionSegs}
      eventDrag={allDayProps.eventDrag}
      eventResize={allDayProps.eventResize}

      // timed content
      {...timedSegsByCol}
      nowIndicatorSegsByCol={nowIndicatorSegsByCol}

      // universal content
      eventSelection={eventSelection}
    />
  )
}

// Extra DayLaneInfo props for the blank header's dayLaneClass hook.
// buildResourceRowConfigs supplies the shared date props.
function buildBlankDayLaneProps(isStack: boolean) {
  return { isStack }
}
