import {
  CalendarContext, DateMarker, DayCol, DayTableCell, DayTableModel, Hit,
  markerKey,
} from '@fullcalendar/preact/protected-api'
import { ResourceApi } from '../resource/api/ResourceApi'
import { Resource } from '../resource/resource'
import { HasEventsByDate } from '../resource/resource-filtering'
import {
  ResourceDayTableColumn, ResourceDayTableColumnGroup, ResourceDayTableModel, indexResourceDayTable,
} from './projection'

/*
The resource views' column model (dates above resources, resources above dates, or no resources),
built from the plain model's date columns. Placeholder columns (a date no resource kept, or every
column without resources) belong to no resource and are inert
*/

const NO_RESOURCES: Resource[] = []

export function buildResourceDayTable(
  dayTableModel: DayTableModel, // the plain one
  resources: Resource[],
  datesAboveResources: boolean,
  hasEventsByDate: HasEventsByDate | null,
  context: CalendarContext,
): ResourceDayTableModel {
  if (!resources.length) {
    return buildResourcelessDayTable(dayTableModel, context)
  }

  let groups = datesAboveResources
    ? buildDatesAboveResourcesGroups(dayTableModel.dayCols, resources, hasEventsByDate, context)
    : buildResourcesAboveDatesGroups(dayTableModel.dayCols, resources, hasEventsByDate, context)

  // per-date filtering asks a per-column question, so it's strictly finer than the view-wide
  // pass that produced `resources`. a resource can clear that and still match no column: its
  // only events fall on a hidden day, or outside every column's rendered range. if that's true
  // of every resource, every column is a placeholder (or there are none), so render plain day
  // columns instead, with no resource participating
  if (hasEventsByDate && !groups.some((group) => group.cols.some((col) => col.resource))) {
    return buildResourcelessDayTable(dayTableModel, context)
  }

  return finishModel(dayTableModel, groups, resources, context)
}

// dates over resources
function buildDatesAboveResourcesGroups(
  dayCols: DayCol[],
  resources: Resource[],
  hasEventsByDate: HasEventsByDate | null,
  context: CalendarContext,
): ResourceDayTableColumnGroup[] {
  // Day boundaries remain major even when filtering leaves only one resource.
  let hasMajor = dayCols.length > 1
  let groups: ResourceDayTableColumnGroup[] = []

  for (let dateI = 0; dateI < dayCols.length; dateI += 1) {
    let dayCol = dayCols[dateI]
    let groupI = groups.length
    let cols: ResourceDayTableColumn[] = []

    for (let resource of resources) {
      if (!hasEventsByDate || hasEventsByDate[dateI][resource.id]) {
        cols.push(buildResourceCol(dayCol, dateI, resource, hasMajor && cols.length === 0, groupI, context))
      }
    }

    if (!cols.length) {
      cols.push(buildPlaceholderCol(dayCol, dateI, hasMajor, groupI))
    }

    groups.push({ key: markerKey(dayCol.date), date: dayCol.date, cols })
  }

  return groups
}

// resources over dates
function buildResourcesAboveDatesGroups(
  dayCols: DayCol[],
  resources: Resource[],
  hasEventsByDate: HasEventsByDate | null,
  context: CalendarContext,
): ResourceDayTableColumnGroup[] {
  let hasMajor = resources.length > 1 && dayCols.length > 1
  let groups: ResourceDayTableColumnGroup[] = []

  for (let resource of resources) {
    let groupI = groups.length
    let cols: ResourceDayTableColumn[] = []

    for (let dateI = 0; dateI < dayCols.length; dateI += 1) {
      if (!hasEventsByDate || hasEventsByDate[dateI][resource.id]) {
        cols.push(buildResourceCol(dayCols[dateI], dateI, resource, hasMajor && cols.length === 0, groupI, context))
      }
    }

    // a resource with no surviving date drops out of the header AND the body entirely, but it
    // still participates (its events, interactions and selection are sliced, and go nowhere).
    // intentional: a filtered view never shows a resource heading spanning zero columns
    if (cols.length) {
      groups.push({ key: resource.id, resource, cols })
    }
  }

  return groups
}

// no resources: every column a placeholder, nothing participates
function buildResourcelessDayTable(dayTableModel: DayTableModel, context: CalendarContext): ResourceDayTableModel {
  let cols = dayTableModel.dayCols.map((dayCol, dateI) => buildPlaceholderCol(dayCol, dateI, dayCol.isMajor, 0))

  return finishModel(dayTableModel, [{ key: '', cols }], NO_RESOURCES, context)
}

function finishModel(
  dayTableModel: DayTableModel,
  groups: ResourceDayTableColumnGroup[],
  resources: Resource[],
  context: CalendarContext,
): ResourceDayTableModel {
  // multi-row daygrid rebuilds the resource fields per row
  let cellRows = dayTableModel.rowCount === 1
    ? null
    : buildResourceCellRows(dayTableModel, [].concat(...groups.map((group) => group.cols)), context)

  return indexResourceDayTable(dayTableModel, groups, cellRows, resources)
}

function buildResourceCol(
  dayCol: DayCol,
  dateI: number,
  resource: Resource,
  isMajor: boolean,
  groupI: number,
  context: CalendarContext,
): ResourceDayTableColumn {
  return {
    ...dayCol,
    ...buildResourceCellFields(resource, dayCol.date, context),
    dateI,
    resource,
    groupI,
    isMajor,
  }
}

function buildPlaceholderCol(dayCol: DayCol, dateI: number, isMajor: boolean, groupI: number): ResourceDayTableColumn {
  return {
    ...dayCol,
    dateI,
    isInert: true,
    attrs: { 'aria-disabled': true },
    resource: null,
    groupI,
    isMajor,
  }
}

function buildResourceCellRows(
  dayTableModel: DayTableModel,
  cols: ResourceDayTableColumn[],
  context: CalendarContext,
): DayTableCell[][] {
  let rows: DayTableCell[][] = []

  for (let row = 0; row < dayTableModel.rowCount; row += 1) {
    rows.push(cols.map((col) => {
      let sourceCell = dayTableModel.cellRows[row][col.dateI]
      let { date, isDisabled } = sourceCell
      let { resource } = col

      if (!resource) {
        return {
          key: markerKey(date),
          date,
          isMajor: col.isMajor,
          isDisabled,
          isInert: true,
          attrs: { 'aria-disabled': true },
        }
      }

      return {
        ...buildResourceCellFields(resource, date, context),
        date,
        isMajor: col.isMajor,
        isDisabled,
      }
    }))
  }

  return rows
}

/*
What makes a day cell resource-specific. A fresh ResourceApi per cell is deliberate: in
multi-row daygrid the same column is rebuilt for each week row.
*/
function buildResourceCellFields(resource: Resource, date: DateMarker, context: CalendarContext) {
  return {
    key: resource.id + ':' + markerKey(date),
    renderProps: { resource: new ResourceApi(context, resource) },
    attrs: { 'data-resource-id': resource.id },
    className: '',
    dateSpanProps: { resourceId: resource.id },
  }
}

/*
One-day views may select across resource columns (the first hit's resource is reported); otherwise
both hits must be in one resource. Dates missing a resource's column (filtered out) don't break the
span: the highlight simply skips them while the reported range stays continuous, like a hidden day
*/
export function isResourceHitComboAllowed(hit0: Hit, hit1: Hit, allowAcrossResources: boolean): boolean {
  return allowAcrossResources || hit0.dateSpan.resourceId === hit1.dateSpan.resourceId
}

// the header's view of a model
export interface ResourceHeaderInput {
  cols: { key: string, date: DateMarker, isMajor: boolean, resource: Resource | null }[]
  groups: { date?: DateMarker, resource?: Resource, cols: ResourceHeaderInput['cols'] }[]
  resourceCount: number
  dateCount: number
  datesAboveResources: boolean
}

export function toResourceHeaderInput(model: ResourceDayTableModel, datesAboveResources: boolean): ResourceHeaderInput {
  return {
    cols: model.cols,
    groups: model.groups,
    resourceCount: model.resources.length,
    dateCount: model.dayCols.length,
    datesAboveResources,
  }
}
