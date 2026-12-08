import {
  DayCol, DayTableModel, DayTableSeg, DateMarker, DayTableLane, SlicedCoordRange, SlicedEventInteraction,
  TimeGridRange, DayTableRange,
} from '@fullcalendar/preact/protected-api'
import { Resource } from '../resource/resource'

/*
The resource views' columns, and how segs in the plain day table's date coordinates go onto them.
Pure, without the hooks (see slicing.ts)
*/

export interface ResourceDayTableColumn extends DayCol {
  dateI: number // index into `dayCols` (column-in-row for multi-row tables)
  resource: Resource | null // null: a placeholder
  groupI: number // index into `groups`
}

export interface ResourceDayTableColumnGroup {
  key: string // date iso (dates above resources) or resource id
  date?: DateMarker // dates above resources
  resource?: Resource // resources above dates
  cols: ResourceDayTableColumn[]
}

export interface ResourceDayTableModel extends DayTableModel {
  cols: ResourceDayTableColumn[] // colCount long, in render order
  groups: ResourceDayTableColumnGroup[]
  // the resources the model was built for, in order: the ones events and selections are sliced for.
  // none in the all-filtered fallback
  resources: Resource[]
  dateFirstCols: number[] // the first view column per dateI
  colLookup: { [dateIAndResourceId: string]: number } // see lookUpResourceCol
}

/*
Indexes a model's columns, given in groups, and the cells they render (one row of them unless the
table has several weeks)
*/
export function indexResourceDayTable(
  dayTableModel: DayTableModel, // the plain one
  groups: ResourceDayTableColumnGroup[],
  cellRows: DayTableModel['cellRows'] | null, // null: one row, the columns themselves
  resources: Resource[],
): ResourceDayTableModel {
  let cols: ResourceDayTableColumn[] = []
  let dateFirstCols: number[] = []
  let colLookup: { [dateIAndResourceId: string]: number } = {}

  for (let group of groups) {
    for (let col of group.cols) {
      let colI = cols.length

      cols.push(col)
      colLookup[buildColLookupKey(col.dateI, col.resource ? col.resource.id : '')] = colI

      if (dateFirstCols[col.dateI] == null) {
        dateFirstCols[col.dateI] = colI
      }
    }
  }

  return {
    daySeries: dayTableModel.daySeries,
    dayCols: dayTableModel.dayCols,
    rowCount: dayTableModel.rowCount,
    colCount: cols.length,
    cellRows: cellRows || [cols],
    headerDates: (cellRows ? cellRows[0] : cols).map((cell) => cell.date),
    cols,
    groups,
    resources,
    dateFirstCols,
    colLookup,
  }
}

/*
The view column of a date column and a resource ('': the date's placeholder), -1 if there's none
(per-date filtering dropped it)
*/
export function lookUpResourceCol(model: ResourceDayTableModel, dateI: number, resourceId: string): number {
  let colI = model.colLookup[buildColLookupKey(dateI, resourceId)]

  return colI == null ? -1 : colI
}

/*
The view-column ranges a date-column range [dateStartI, dateEndI) covers for a resource ('': the
placeholders). Adjacent columns merge only within a group: with dates above resources, one resource's
columns for consecutive dates ARE adjacent but belong to different date groups, and a seg spanning them
must break so each date renders its own segment. A missing column breaks the range too
*/
export function computeResourceColRanges(
  model: ResourceDayTableModel,
  dateStartI: number,
  dateEndI: number,
  resourceId: string,
): SlicedCoordRange[] {
  let ranges: SlicedCoordRange[] = []
  let currentRange: SlicedCoordRange | null = null
  let currentGroupI = -1

  for (let dateI = dateStartI; dateI < dateEndI; dateI += 1) {
    let colI = lookUpResourceCol(model, dateI, resourceId)

    if (colI !== -1) {
      let { groupI } = model.cols[colI]

      if (currentRange && currentRange.end === colI && currentGroupI === groupI) {
        currentRange.end = colI + 1
        currentRange.isEnd = dateI === dateEndI - 1
      } else {
        currentRange = {
          start: colI,
          end: colI + 1,
          isStart: dateI === dateStartI,
          isEnd: dateI === dateEndI - 1,
        }
        currentGroupI = groupI
        ranges.push(currentRange)
      }
    } else {
      currentRange = null
      currentGroupI = -1
    }
  }

  return ranges
}

function buildColLookupKey(dateI: number, resourceId: string): string {
  return dateI + ':' + resourceId
}

// projection onto the view columns
// -------------------------------------------------------------------------------------------------

/*
Each resource's segs into its columns, each followed by the keyless ones there (`keylessInResources`),
then the keyless ones in the placeholders (`keylessInPlaceholders`). New seg objects spread the date
coordinates' seg, so its eventRange carries over
*/
export function projectSegs(
  segsByKey: { [key: string]: DayTableSeg[] },
  model: ResourceDayTableModel,
  lane: DayTableLane,
  keylessInResources: boolean,
  keylessInPlaceholders: boolean,
): DayTableSeg[] {
  let segs: DayTableSeg[] = []

  for (let resource of model.resources) {
    pushSegs(segs, segsByKey[resource.id], model, lane, resource.id)

    if (keylessInResources) {
      pushSegs(segs, segsByKey[''], model, lane, resource.id)
    }
  }

  if (keylessInPlaceholders) {
    pushSegs(segs, segsByKey[''], model, lane, '')
  }

  return segs
}

function pushSegs(
  segs: DayTableSeg[],
  dateSegs: DayTableSeg[],
  model: ResourceDayTableModel,
  lane: DayTableLane,
  resourceId: string,
): void {
  for (let seg of dateSegs) {
    if (lane.kind === 'dayGrid') {
      // a [start, end) of date columns in a row, over the resource's view columns of that row
      let dayGridSeg = seg as any

      for (let colRange of computeResourceColRanges(model, dayGridSeg.start, dayGridSeg.end, resourceId)) {
        segs.push({
          ...dayGridSeg,
          ...colRange,
          isStart: dayGridSeg.isStart && colRange.isStart,
          isEnd: dayGridSeg.isEnd && colRange.isEnd,
        })
      }
    } else {
      // a date column's seg into the resource's view column of that date, if there is one
      let col = lookUpResourceCol(model, (seg as TimeGridRange).col, resourceId)

      if (col !== -1) {
        segs.push({ ...seg, col } as DayTableSeg)
      }
    }
  }
}

/*
A drag's or resize's entries per resource ('' for none) onto the view columns: each resource's segs in
its columns, the keyless segs in every resource's columns (never the placeholders), and the resources'
metadata only. A keyless interaction alone doesn't render, though it has segs
*/
export function projectInteraction(
  entries: { [key: string]: SlicedEventInteraction<DayTableRange> | null },
  model: ResourceDayTableModel,
  lane: DayTableLane,
): SlicedEventInteraction<DayTableRange> | null {
  let keyless = entries['']
  let affectedInstances = {}
  let segs: DayTableSeg[] = []
  let isActive = false
  let isEvent = false

  for (let resource of model.resources) {
    let entry = entries[resource.id]

    if (entry) {
      isActive = true
      isEvent = isEvent || entry.isEvent
      Object.assign(affectedInstances, entry.affectedInstances)
      pushSegs(segs, entry.segs, model, lane, resource.id)
    }

    if (keyless) {
      pushSegs(segs, keyless.segs, model, lane, resource.id)
    }
  }

  return isActive ? { affectedInstances, segs, isEvent } : null
}

/*
The now indicator's date-column segs put into every view column of their date. Only the first column
of a date gets the dot, unless resources are above several dates (each resource's line is separate then)
*/
export function expandNowIndicatorSegs(
  dateSegs: TimeGridRange[],
  model: ResourceDayTableModel,
  datesAboveResources: boolean,
): TimeGridRange[] {
  let alwaysShowDot = !datesAboveResources && model.dayCols.length > 1
  let segs: TimeGridRange[] = []

  for (let dateSeg of dateSegs) {
    model.cols.forEach((col, colI) => {
      if (col.dateI === dateSeg.col) {
        segs.push({
          ...dateSeg,
          col: colI,
          showDot: alwaysShowDot || model.dateFirstCols[dateSeg.col] === colI,
        })
      }
    })
  }

  return segs
}
