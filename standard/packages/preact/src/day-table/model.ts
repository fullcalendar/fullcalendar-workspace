import { DateEnv } from '../datelib/env'
import { PlainMs, addDays, dayOfWeek, markerKey } from '../datelib/marker'
import { DateRange, rangeContainsMarker } from '../datelib/date-range'
import { Duration } from '../datelib/duration'
import { DateProfile, isMajorUnit } from '../date-profile/DateProfileGenerator'
import { HiddenDays } from '../date-profile/hidden-days'
import { DayTableCell } from './day-grid-range'
import { DaySeries, buildDaySeries } from './day-series'
import { Dictionary } from '../util/object'

/*
The day-table views' model (DayGrid, TimeGrid, MultiMonth's months): their date columns, in rows of
weeks or one row. Plain objects, built by pure functions. The resource views build theirs from it
(premium resource-day-table)
*/

// a date column: one date of the table's first row, with its range (slot-widened in TimeGrid)
export interface DayCol {
  key: string
  date: PlainMs
  range: DateRange
  isMajor: boolean
  isDisabled: boolean
  isInert?: boolean // structural columns that cannot be interaction targets
  renderProps?: Dictionary
  attrs?: Dictionary
  className?: string
  dateSpanProps?: Dictionary
}

export interface DayColSlotRange {
  slotMinTime: Duration
  slotMaxTime: Duration
}

export interface DayTableModel {
  // the date dimension (the coordinates events are sliced in)
  daySeries: DaySeries
  dayCols: DayCol[] // one per date column: dates per row
  rowCount: number

  // the view columns (the resource views have more than dayCols)
  colCount: number // view columns per row
  cellRows: DayTableCell[][] // rowCount × colCount. the layouts, hits and scrolling read these
  headerDates: PlainMs[] // cellRows[0] dates
}

export interface DayTableModelConfig {
  breakOnWeeks: boolean // DayGrid: rows of weeks for year/month/week ranges
  majorUnit?: string // DayGrid single-row. TimeGrid: none, keeping every column non-major
  slotRange?: DayColSlotRange // TimeGrid: the columns' ranges are slot-widened
}

/*
A plain model: one column per date, no entities
*/
export function buildDayTableModel(
  dateProfile: DateProfile,
  hiddenDays: HiddenDays, // the generator's, so a subclass's isHiddenDay applies
  dateEnv: DateEnv,
  config: DayTableModelConfig,
): DayTableModel {
  const daySeries = buildDaySeries(dateProfile.renderRange, hiddenDays)
  const activeRange = dateProfile.activeDayRange || dateProfile.activeRange
  const { majorUnit, slotRange } = config
  const { dates } = daySeries
  let daysPerRow: number
  let rowCount: number

  if (config.breakOnWeeks) {
    // count columns until the day-of-week repeats
    let firstDay = dayOfWeek(dates[0])

    for (daysPerRow = 1; daysPerRow < dates.length; daysPerRow += 1) {
      if (dayOfWeek(dates[daysPerRow]) === firstDay) {
        break
      }
    }
    rowCount = Math.ceil(dates.length / daysPerRow)
  } else {
    rowCount = 1
    daysPerRow = dates.length
  }

  const cellRows: DayTableCell[][] = []

  for (let row = 0; row < rowCount; row += 1) {
    let cells: DayTableCell[] = []

    for (let col = 0; col < daysPerRow; col += 1) {
      let date = dates[row * daysPerRow + col]

      cells.push({
        key: markerKey(date),
        date,
        isMajor: majorUnit ? isMajorUnit(date, majorUnit, dateEnv) : false,
        isDisabled: activeRange === null || (
          activeRange !== undefined && !rangeContainsMarker(activeRange, date)
        ),
      })
    }

    cellRows.push(cells)
  }

  const dayCols: DayCol[] = cellRows[0].map((cell) => ({
    ...cell,
    range: slotRange
      ? {
        start: dateEnv.add(cell.date, slotRange.slotMinTime),
        end: dateEnv.add(cell.date, slotRange.slotMaxTime),
      }
      : {
        start: cell.date,
        end: addDays(cell.date, 1),
      },
  }))

  return {
    daySeries,
    dayCols,
    rowCount,
    colCount: dayCols.length,
    cellRows,
    headerDates: dates.slice(0, daysPerRow),
  }
}
