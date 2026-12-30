import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { DateTimeFormatPartWithWeek, Duration } from '@fullcalendar/preact/public-api'
import {
  asCleanDays, asRoughMinutes, asRoughSeconds, createFormatter, DateEnv, DateRange, diffWholeDays,
  greatestDurationDenominator, isInt, joinDateTimeFormatParts, padStart, PlainMs, ZonedMs,
} from '@fullcalendar/preact/protected-api'
import type { TimelineSlot, TimelineHeaderCellData } from './timeline-date-profile'
import { MAX_AUTO_SLOTS_PER_LABEL, SlotOptions } from './slot-options'

export function resolveHeaderFormats(
  labelInterval: Duration,
  currentRange: DateRange,
  dateEnv: DateEnv,
  allOptions: BaseOptionsRefined,
) {
  let input = allOptions.slotHeaderFormat
  let rawFormats: any[]
  let headerFormatUnits: (string | null)[]

  if (Array.isArray(input)) {
    rawFormats = input
    headerFormatUnits = input.map(inferHeaderFormatUnit)
  } else if (input != null) {
    rawFormats = [input]
    headerFormatUnits = [inferHeaderFormatUnit(input)]
  } else {
    const computed = computeHeaderFormats(labelInterval, currentRange, dateEnv, allOptions)
    rawFormats = computed.formats
    headerFormatUnits = computed.units
  }

  return { headerFormats: rawFormats.map((format) => createFormatter(format)), headerFormatUnits }
}

// The header rows' formats. Module-level, so the formats they build are kept
const YEAR_FORMAT = { year: 'numeric' }
const YEAR_MONTH_FORMAT = { year: 'numeric', month: 'long' }
const MONTH_FORMAT = { month: 'long' }
const SHORT_MONTH_FORMAT = { month: 'short' }
const SHORT_WEEK_FORMAT = { week: 'short' }
const NARROW_WEEK_FORMAT = { week: 'narrow' }
const WEEKDAY_DAY_FORMAT = { weekday: 'narrow', day: 'numeric' }
const WEEKDAY_MONTH_DAY_FORMAT = { weekday: 'short', day: 'numeric', month: 'numeric', omitCommas: true }
const HOUR_FORMAT = { hour: 'numeric', minute: '2-digit', omitZeroMinute: true, meridiem: 'short' }
const HOUR_ONLY_FORMAT = { hour: 'numeric', meridiem: 'short' }
const HOUR_MINUTE_FORMAT = { hour: 'numeric', minute: 'numeric', meridiem: 'short' }
const HOUR_MINUTE_LOWER_FORMAT = { hour: 'numeric', minute: '2-digit', meridiem: 'lowercase' }
const HOUR_MINUTE_SECOND_FORMAT = { hour: 'numeric', minute: '2-digit', second: '2-digit', meridiem: 'lowercase' }
const MINUTE_SUFFIX_FORMAT = (params) => ':' + padStart(params.date.minute, 2)
const SECOND_SUFFIX_FORMAT = (params) => ':' + padStart(params.date.second, 2)
const MILLISECOND_SUFFIX_FORMAT = (params) => '.' + padStart(params.date.millisecond, 3)

function computeHeaderFormats(
  labelInterval: Duration,
  currentRange: DateRange,
  dateEnv: DateEnv,
  allOptions: BaseOptionsRefined,
): { formats: any[], units: (string | null)[] } {
  let format1
  let format2
  let unit1: string | null = null
  let unit2: string | null = null
  let unit = greatestDurationDenominator(labelInterval).unit
  const weekNumbersVisible = allOptions.weekNumbers
  let format0 = (format1 = (format2 = null))
  let unit0: string | null = null

  // NOTE: weekNumber computation function wont work

  if ((unit === 'week') && !weekNumbersVisible) {
    unit = 'day'
  }

  switch (unit) {
    case 'year':
      format0 = YEAR_FORMAT // '2015'
      unit0 = 'year'
      break

    case 'month':
      if (dateEnv.diffWholeYears(currentRange.start, currentRange.end) > 1) {
        format0 = YEAR_FORMAT // '2015'
        unit0 = 'year'
      }

      format1 = SHORT_MONTH_FORMAT // 'Jan'
      unit1 = 'month'
      break

    case 'week':
      if (dateEnv.diffWholeYears(currentRange.start, currentRange.end) > 1) {
        format0 = YEAR_FORMAT // '2015'
        unit0 = 'year'
      }

      format1 = NARROW_WEEK_FORMAT // 'Wk4'
      unit1 = 'week'
      break

    case 'day':
      if (dateEnv.diffWholeYears(currentRange.start, currentRange.end) > 1) {
        format0 = YEAR_MONTH_FORMAT // 'January 2014'
        unit0 = 'month'
      } else if (dateEnv.diffWholeMonths(currentRange.start, currentRange.end) > 1) {
        format0 = MONTH_FORMAT // 'January'
        unit0 = 'month'
      }

      if (weekNumbersVisible) {
        format1 = SHORT_WEEK_FORMAT // 'Wk 4'
        unit1 = 'week'
      }

      format2 = WEEKDAY_DAY_FORMAT // 'Su 9'
      unit2 = 'day'
      break

    case 'hour':
      if (weekNumbersVisible) {
        format0 = SHORT_WEEK_FORMAT // 'Wk 4'
        unit0 = 'week'
      }

      if (diffWholeDays(currentRange.start, currentRange.end) > 1) {
        format1 = WEEKDAY_MONTH_DAY_FORMAT // Sat 4/7
        unit1 = 'day'
      }

      format2 = HOUR_FORMAT
      unit2 = null
      break

    case 'minute':
      // sufficiently large number of different minute cells?
      if ((asRoughMinutes(labelInterval) / 60) >= MAX_AUTO_SLOTS_PER_LABEL) {
        format0 = HOUR_ONLY_FORMAT
        format1 = MINUTE_SUFFIX_FORMAT // ':30'
      } else {
        format0 = HOUR_MINUTE_FORMAT
      }
      break

    case 'second':
      // sufficiently large number of different second cells?
      if ((asRoughSeconds(labelInterval) / 60) >= MAX_AUTO_SLOTS_PER_LABEL) {
        format0 = HOUR_MINUTE_LOWER_FORMAT // '8:30 PM'
        format1 = SECOND_SUFFIX_FORMAT // ':30'
      } else {
        format0 = HOUR_MINUTE_SECOND_FORMAT // '8:30:45 PM'
      }
      break

    case 'millisecond':
      format0 = HOUR_MINUTE_SECOND_FORMAT // '8:30:45 PM'
      format1 = MILLISECOND_SUFFIX_FORMAT
      break
  }

  return {
    formats: ([] as any[]).concat(
      format0 || [],
      format1 || [],
      format2 || [],
    ),
    units: ([] as (string | null)[]).concat(
      format0 ? [unit0] : [],
      format1 ? [unit1] : [],
      format2 ? [unit2] : [],
    ),
  }
}

function inferHeaderFormatUnit(rawFormat: any): string | null {
  if (typeof rawFormat === 'object' && rawFormat) {
    if (
      rawFormat.fractionalSecondDigits ||
      rawFormat.second ||
      rawFormat.minute ||
      rawFormat.hour ||
      rawFormat.timeZoneName
    ) {
      return 'time'
    }
    if (rawFormat.day || rawFormat.weekday) {
      return 'day'
    }
    if (rawFormat.week) {
      return 'week'
    }
    if (rawFormat.month) {
      return 'month'
    }
    if (rawFormat.year) {
      return 'year'
    }
  }

  return null
}

export function buildHeaderRows(
  slots: TimelineSlot[],
  { headerFormats: formats, headerFormatUnits }: ReturnType<typeof resolveHeaderFormats>,
  { slotDuration, slotsPerLabel, labelInterval }: SlotOptions,
  startDate: PlainMs,
  usesVisibleDayGroups: boolean,
  dateEnv: DateEnv,
) {
  let cellRows = formats.map(() => []) // indexed by row,col
  let slotAsDays = asCleanDays(slotDuration)
  let guessedSlotUnit =
    slotAsDays === 7 ? 'week' :
      slotAsDays === 1 ? 'day' :
        null

  // builds cellRows and slotCells
  let slotIndex = 0
  for (const { key: slotKey, date, range, isMajor, activeDate } of slots) {
    const start = range?.start

    for (let row = 0; row < formats.length; row += 1) {
      let format = formats[row]
      let rowCells = cellRows[row]
      let leadingCell = rowCells[rowCells.length - 1]
      let isLastRow = row === formats.length - 1
      let isSuperRow = formats.length > 1 && !isLastRow // more than one row and not the last
      let newCell = null
      let rowUnit = headerFormatUnits[row] || (isLastRow ? guessedSlotUnit : null)
      const key = rowUnit + ':' + slotKey

      if (isSuperRow) {
        let textParts = formatCell(date, start, format, dateEnv)
        if (!leadingCell || (leadingCell.text !== joinDateTimeFormatParts(textParts))) {
          newCell = buildCellObject(key, slotIndex, date, start, isMajor, textParts, rowUnit)
        } else {
          leadingCell.colspan += 1
        }
      } else if (
        !leadingCell ||
        (usesVisibleDayGroups
          ? slotIndex % slotsPerLabel === 0
          : isInt(dateEnv.countDurationsBetween(startDate, date, labelInterval)))
      ) {
        let textParts = formatCell(date, start, format, dateEnv)
        newCell = buildCellObject(key, slotIndex, date, start, isMajor, textParts, rowUnit)
      } else {
        leadingCell.colspan += 1
      }

      if (newCell) {
        newCell.activeDate = activeDate
        rowCells.push(newCell)
      } else if (leadingCell.activeDate === null && activeDate != null) {
        leadingCell.activeDate = activeDate
      }
    }
    slotIndex++
  }

  return cellRows
}

// with `start`, the second of two repeated hours gets its own offset and time zone name
function formatCell(
  date: PlainMs,
  start: ZonedMs | undefined,
  format: any,
  dateEnv: DateEnv,
): DateTimeFormatPartWithWeek[] {
  return start == null ? dateEnv.formatToParts(date, format) : dateEnv.formatZonedToParts(start, format)
}

function buildCellObject(
  key: string,
  slotStart: number,
  date: PlainMs,
  start: ZonedMs | undefined,
  isMajor: boolean,
  textParts: DateTimeFormatPartWithWeek[],
  rowUnit: string,
): TimelineHeaderCellData {
  const text = joinDateTimeFormatParts(textParts)
  return { key, slotStart, date, start, isMajor, text, textParts, rowUnit, colspan: 1 } // colspan mutated later
}
