import {
  createViewComponent,
  DAY_GRID_LANE,
  DayGridLayout,
  DayGridRange,
  useDayGridViewData,
  useHitComboRule,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import { useMemo } from 'react'
import { ResourceViewProps } from '../../resource/view-props'
import { computeHasEventsByDate } from '../../resource/resource-filtering'
import {
  buildResourceDayTable,
  isResourceHitComboAllowed,
} from '../../resource-day-table/model'
import { useResourceDayTableSegs } from '../../resource-day-table/slicing'
import { useDayTableResources } from '../../resource-day-table/useDayTableResources'
import { useResourceHeaderTiers } from '../../resource-day-table/header-tier'

// memoized on its props, and marked as a view (see createViewComponent)
export const ResourceDayGridView = createViewComponent(ResourceDayGridViewBody)

function ResourceDayGridViewBody(props: ResourceViewProps) {
  const context = useViewContext()
  const { options } = context
  const { zone } = context.dateEnv
  const { dateProfile } = props

  const { resourceStore, resources } = useDayTableResources(props)
  const { dayTableModel: plainModel, datesRepDistinctDays, todayRange } = useDayGridViewData(dateProfile)
  const { dayCols } = plainModel // the first row's dates, as whole days

  // a multi-row column represents one weekday across many dates, so it has no single date
  // to filter by — those views keep view-wide filtering only. nextDayThreshold matches how
  // the renderer decides which day a timed event's tail belongs to
  const isFilteredByDate = options.filterResourcesWithEvents && dayCols.length > 1 && plainModel.rowCount === 1
  const hasEventsByDate = useMemo(
    () => isFilteredByDate
      ? computeHasEventsByDate(props.rawEventStore, resourceStore, dayCols, zone, options.nextDayThreshold)
      : null,
    [isFilteredByDate, props.rawEventStore, resourceStore, dayCols, zone, options.nextDayThreshold],
  )

  const { datesAboveResources } = options
  const model = useMemo(
    () => buildResourceDayTable(plainModel, resources, datesAboveResources, hasEventsByDate, context),
    [plainModel, resources, datesAboveResources, hasEventsByDate, context],
  )
  const slicedProps = useResourceDayTableSegs<DayGridRange>(
    props,
    model,
    DAY_GRID_LANE,
    dateProfile,
    options.nextDayThreshold,
    context,
  )

  const businessHours = Boolean(options.businessHours)
  const blankRenderProps = useMemo(() => buildBlankDayCellProps(businessHours), [businessHours])
  const headerTiers = useResourceHeaderTiers(
    model,
    datesRepDistinctDays,
    dateProfile,
    todayRange,
    options.dayCellClass,
    blankRenderProps,
  )

  useHitComboRule((hit0, hit1) => (
    isResourceHitComboAllowed(hit0, hit1, model.dayCols.length === 1)
  ))

  return (
    <DayGridLayout
      labelId={props.labelId}
      labelStr={props.labelStr}

      dateProfile={dateProfile}
      todayRange={todayRange}
      cellRows={model.cellRows}
      forPrint={props.forPrint}
      className={props.className}

      // header content
      headerTiers={headerTiers}

      // body content
      fgEventSegs={slicedProps.fgEventSegs}
      bgEventSegs={slicedProps.bgEventSegs}
      businessHourSegs={slicedProps.businessHourSegs}
      dateSelectionSegs={slicedProps.dateSelectionSegs}
      eventDrag={slicedProps.eventDrag}
      eventResize={slicedProps.eventResize}
      eventSelection={slicedProps.eventSelection}
    />
  )
}

// Extra DayCellInfo props for the blank header's dayCellClass hook.
// buildResourceRowConfigs supplies the shared date props.
function buildBlankDayCellProps(businessHours: boolean) {
  return {
    inPopover: false,
    hasNavLink: false,
    text: '',
    textParts: [],
    weekdayText: '',
    dayNumberText: '',
    monthText: '',
    options: { businessHours },
  }
}
