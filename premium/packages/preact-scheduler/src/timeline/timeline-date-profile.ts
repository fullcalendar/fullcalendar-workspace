import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { Duration, DateTimeFormatPartWithWeek } from '@fullcalendar/preact/public-api'
import {
  config, computeVisibleDayRange, DateProfile, asCleanDays, addDays, wholeDivideDurations, PlainMs,
  startOfDay, createDuration, DateEnv, diffWholeDays, asRoughMs, createFormatter, greatestDurationDenominator,
  asRoughMinutes, padStart, asRoughSeconds, DateRange, isInt, DateProfileGenerator,
  computeMajorUnit,
  isMajorUnit,
  warn,
  rangeContainsMarker,
  joinDateTimeFormatParts,
  markerKey,
  ZonedMs,
  ZonedRange,
} from '@fullcalendar/preact/protected-api'
import { buildTimeAxis } from './timeline-time-axis'

export interface TimelineDateProfile {
  labelInterval: Duration
  slotDuration: Duration
  slotsPerLabel: number
  headerFormats: any
  headerFormatUnits: (string | null)[]
  isTimeScale: boolean
  largeUnit: string
  snapDuration: Duration
  snapsPerSlot: number
  normalizedRange: DateRange // snaps to unit. adds in slotMinTime/slotMaxTime
  timeWindowMs: number
  slots: TimelineSlot[] // the visible ones
  snapDiffToIndex: number[] // only used by the civil day-axis coverage path. empty for timed axes
  snapCnt: number
  slotCnt: number
  cellRows: TimelineHeaderCellData[][]
}

export interface TimelineSlot {
  key: string // for React and the virtualizers
  date: PlainMs
  range?: ZonedRange // its moments. Only on timed axes, where the same `date` can come twice
  isMajor: boolean
}

export interface TimelineHeaderCellData {
  key: string // rowUnit + the slot's key

  date: PlainMs
  start?: ZonedMs // the moment. only on timed axes
  isMajor: boolean
  text: string
  textParts: DateTimeFormatPartWithWeek[]
  rowUnit: string
  colspan: number
}

const MIN_AUTO_LABELS = 18 // more than `12` months but less that `24` hours
const MAX_AUTO_SLOTS_PER_LABEL = 6 // allows 6 10-min slots in an hour
const MAX_AUTO_CELLS = 200 // allows 4-days to have a :30 slot duration
config.MAX_TIMELINE_SLOTS = 1000

// potential nice values for slot-duration and interval-duration
const STOCK_SUB_DURATIONS = [ // from largest to smallest
  { years: 1 },
  { months: 1 },
  { days: 1 },
  { hours: 1 },
  { minutes: 30 },
  { minutes: 15 },
  { minutes: 10 },
  { minutes: 5 },
  { minutes: 1 },
  { seconds: 30 },
  { seconds: 15 },
  { seconds: 10 },
  { seconds: 5 },
  { seconds: 1 },
  { milliseconds: 500 },
  { milliseconds: 100 },
  { milliseconds: 10 },
  { milliseconds: 1 },
]

export function buildTimelineDateProfile(
  dateProfile: DateProfile,
  dateEnv: DateEnv,
  allOptions: BaseOptionsRefined,
  dateProfileGenerator: DateProfileGenerator,
): TimelineDateProfile {
  let tDateProfile = {
    labelInterval: allOptions.slotHeaderInterval,
    slotDuration: allOptions.slotDuration,
  } as TimelineDateProfile

  validateLabelAndSlot(tDateProfile, dateProfile, dateEnv) // validate after computed grid duration
  ensureLabelInterval(tDateProfile, dateProfile, dateEnv)
  ensureSlotDuration(tDateProfile, dateProfile, dateEnv)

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
    const computed = computeHeaderFormats(tDateProfile, dateProfile, dateEnv, allOptions)
    rawFormats = computed.formats
    headerFormatUnits = computed.units
  }

  tDateProfile.headerFormats = rawFormats.map((rawFormat) => createFormatter(rawFormat))
  tDateProfile.headerFormatUnits = headerFormatUnits

  tDateProfile.isTimeScale = Boolean(tDateProfile.slotDuration.milliseconds)

  let largeUnit = null
  if (!tDateProfile.isTimeScale) {
    const slotUnit = greatestDurationDenominator(tDateProfile.slotDuration).unit
    if (/year|month|week/.test(slotUnit)) {
      largeUnit = slotUnit
    }
  }

  tDateProfile.largeUnit = largeUnit

  /*
  console.log('label interval =', timelineView.labelInterval.humanize())
  console.log('slot duration =', timelineView.slotDuration.humanize())
  console.log('header formats =', timelineView.headerFormats)
  console.log('isTimeScale', timelineView.isTimeScale)
  console.log('largeUnit', timelineView.largeUnit)
  */

  let rawSnapDuration = allOptions.snapDuration
  let snapDuration
  let snapsPerSlot

  if (rawSnapDuration) {
    snapDuration = createDuration(rawSnapDuration)
    snapsPerSlot = wholeDivideDurations(tDateProfile.slotDuration, snapDuration)
    // ^ TODO: warning if not whole?
  }

  if (snapsPerSlot == null) {
    snapDuration = tDateProfile.slotDuration
    snapsPerSlot = 1
  }

  tDateProfile.snapDuration = snapDuration
  tDateProfile.snapsPerSlot = snapsPerSlot

  // more...

  let timeWindowMs = asRoughMs(dateProfile.slotMaxTime) - asRoughMs(dateProfile.slotMinTime)

  // TODO: why not use normalizeRange!?
  let normalizedStart = normalizeDate(dateProfile.renderRange.start, tDateProfile, dateEnv)
  let normalizedEnd = normalizeDate(dateProfile.renderRange.end, tDateProfile, dateEnv)

  // apply slotMinTime/slotMaxTime
  // TODO: View should be responsible.
  if (tDateProfile.isTimeScale) {
    normalizedStart = dateEnv.add(normalizedStart, dateProfile.slotMinTime)
    normalizedEnd = dateEnv.add(
      addDays(normalizedEnd, -1),
      dateProfile.slotMaxTime,
    )
  }

  tDateProfile.timeWindowMs = timeWindowMs
  tDateProfile.normalizedRange = { start: normalizedStart, end: normalizedEnd }

  const majorUnit = computeMajorUnit(dateProfile, dateEnv)
  const isDateVisible = (date: PlainMs) => isValidDate(date, tDateProfile, dateProfile, dateProfileGenerator)
  const buildSlot = (key: string, date: PlainMs, range?: ZonedRange): TimelineSlot => ({
    key, date, range, isMajor: isMajorUnit(date, majorUnit, dateEnv),
  })

  if (tDateProfile.isTimeScale) {
    tDateProfile.slots = buildTimeAxis(
      buildDayWindows(tDateProfile.normalizedRange, timeWindowMs),
      tDateProfile.slotDuration,
      dateEnv,
      isDateVisible,
    ).map((range) => buildSlot(String(range.start), dateEnv.zone.toPlain(range.start), range))
  } else {
    tDateProfile.slots = []

    for (let date = normalizedStart; date < normalizedEnd; date = dateEnv.add(date, tDateProfile.slotDuration)) {
      if (isDateVisible(date)) {
        tDateProfile.slots.push(buildSlot(markerKey(date), date))
      }
    }
  }

  if (tDateProfile.isTimeScale) {
    // visible slots are the authority for timed-axis geometry. a DST-transition day is not
    // necessarily divisible by slotDuration, so slotCnt must NOT be derived from snap counts
    tDateProfile.snapDiffToIndex = [] // only consulted by the civil day-axis coverage path
    tDateProfile.snapCnt = tDateProfile.slots.length * tDateProfile.snapsPerSlot
    tDateProfile.slotCnt = tDateProfile.slots.length
  } else {
    let snapIndex = -1
    const snapDiffToIndex = []
    let date = normalizedStart

    while (date < normalizedEnd) {
      if (isDateVisible(date)) {
        snapIndex += 1
        snapDiffToIndex.push(snapIndex)
      } else {
        snapDiffToIndex.push(snapIndex + 0.5)
      }
      date = dateEnv.add(date, tDateProfile.snapDuration)
    }

    tDateProfile.snapDiffToIndex = snapDiffToIndex
    tDateProfile.snapCnt = snapIndex + 1 // is always one behind
    tDateProfile.slotCnt = tDateProfile.snapCnt / tDateProfile.snapsPerSlot
  }

  // more...

  tDateProfile.cellRows = buildCellRows(tDateProfile, dateEnv)
  tDateProfile.slotsPerLabel = wholeDivideDurations(tDateProfile.labelInterval, tDateProfile.slotDuration)

  return tDateProfile
}

// the visible hours of each day. Those past midnight (slotMaxTime: '26:00') end with a window on the next day
function buildDayWindows(normalizedRange: DateRange, timeWindowMs: number): DateRange[] {
  const windows: DateRange[] = []

  for (let { start, end } = normalizedRange; start < end; start = addDays(start, 1)) {
    windows.push({ start, end: Math.min(start + Math.min(timeWindowMs, 86400000), end) as PlainMs })
  }

  return windows
}

/*
snaps to appropriate unit
*/
export function normalizeDate(date: PlainMs, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): PlainMs {
  let normalDate = date

  if (!tDateProfile.isTimeScale) {
    normalDate = startOfDay(normalDate)

    if (tDateProfile.largeUnit) {
      normalDate = dateEnv.startOf(normalDate, tDateProfile.largeUnit)
    }
  }

  return normalDate
}

/*
snaps to appropriate unit
*/
/*
Time-scale axes include hours past midnight when slotMaxTime is beyond a day (#6394).
Day-or-coarser axes ignore slotMinTime/slotMaxTime, so only check the current range for them.
*/
export function isNowInTimelineRange(nowDate: PlainMs, dateProfile: DateProfile, tDateProfile: TimelineDateProfile): boolean {
  return rangeContainsMarker(dateProfile.currentRange, nowDate) || (
    tDateProfile.isTimeScale &&
    rangeContainsMarker(tDateProfile.normalizedRange, nowDate)
  )
}

export function normalizeRange(range: DateRange, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): DateRange {
  if (!tDateProfile.isTimeScale) {
    range = computeVisibleDayRange(range)

    if (tDateProfile.largeUnit) {
      let dayRange = range // preserve original result

      range = {
        start: dateEnv.startOf(range.start, tDateProfile.largeUnit),
        end: dateEnv.startOf(range.end, tDateProfile.largeUnit),
      }

      // if date is partially through the interval, or is in the same interval as the start,
      // make the exclusive end be the *next* interval
      if (range.end !== dayRange.end || range.end <= range.start) {
        range = {
          start: range.start,
          end: dateEnv.add(range.end, tDateProfile.slotDuration),
        }
      }
    }
  }

  return range
}

export function isValidDate(
  date: PlainMs,
  tDateProfile: TimelineDateProfile,
  dateProfile: DateProfile,
  dateProfileGenerator: DateProfileGenerator,
) {
  if (dateProfileGenerator.isHiddenDay(date)) {
    return false
  }

  if (tDateProfile.isTimeScale) {
    // determine if the time is within slotMinTime/slotMaxTime, which may have wacky values
    let day = startOfDay(date)
    let timeMs = date - day
    let ms = timeMs - asRoughMs(dateProfile.slotMinTime) // milliseconds since slotMinTime
    ms = ((ms % 86400000) + 86400000) % 86400000 // make negative values wrap to 24hr clock
    return ms < tDateProfile.timeWindowMs // before the slotMaxTime?
  }

  return true
}

function validateLabelAndSlot(tDateProfile: TimelineDateProfile, dateProfile: DateProfile, dateEnv: DateEnv) {
  const { currentRange } = dateProfile

  // make sure labelInterval doesn't exceed the max number of cells
  if (tDateProfile.labelInterval) {
    const labelCnt = dateEnv.countDurationsBetween(
      currentRange.start,
      currentRange.end,
      tDateProfile.labelInterval,
    )
    if (labelCnt > config.MAX_TIMELINE_SLOTS) {
      warn('Invalid option `slotHeaderInterval`: too many timeline cells.')
      tDateProfile.labelInterval = null
    }
  }

  // make sure slotDuration doesn't exceed the maximum number of cells
  if (tDateProfile.slotDuration) {
    const slotCnt = dateEnv.countDurationsBetween(
      currentRange.start,
      currentRange.end,
      tDateProfile.slotDuration,
    )
    if (slotCnt > config.MAX_TIMELINE_SLOTS) {
      warn('Invalid option `slotDuration`: too many timeline cells.')
      tDateProfile.slotDuration = null
    }
  }

  // make sure labelInterval is a multiple of slotDuration
  if (tDateProfile.labelInterval && tDateProfile.slotDuration) {
    const slotsPerLabel = wholeDivideDurations(tDateProfile.labelInterval, tDateProfile.slotDuration)
    if (slotsPerLabel === null || slotsPerLabel < 1) {
      warn('Invalid option `slotHeaderInterval`: must be a multiple of `slotDuration`.')
      tDateProfile.slotDuration = null
    }
  }
}

function ensureLabelInterval(tDateProfile: TimelineDateProfile, dateProfile: DateProfile, dateEnv: DateEnv) {
  const { currentRange } = dateProfile
  let { labelInterval } = tDateProfile

  if (!labelInterval) {
    // compute based off the slot duration
    // find the largest label interval with an acceptable slots-per-label
    let input
    if (tDateProfile.slotDuration) {
      for (input of STOCK_SUB_DURATIONS) {
        const tryLabelInterval = createDuration(input)
        const slotsPerLabel = wholeDivideDurations(tryLabelInterval, tDateProfile.slotDuration)
        if (slotsPerLabel !== null && slotsPerLabel <= MAX_AUTO_SLOTS_PER_LABEL) {
          labelInterval = tryLabelInterval
          break
        }
      }

      // use the slot duration as a last resort
      if (!labelInterval) {
        labelInterval = tDateProfile.slotDuration
      }

    // compute based off the view's duration
    // find the largest label interval that yields the minimum number of labels
    } else {
      for (input of STOCK_SUB_DURATIONS) {
        labelInterval = createDuration(input)
        const labelCnt = dateEnv.countDurationsBetween(
          currentRange.start,
          currentRange.end,
          labelInterval,
        )
        if (labelCnt >= MIN_AUTO_LABELS) {
          break
        }
      }
    }

    tDateProfile.labelInterval = labelInterval
  }

  return labelInterval
}

function ensureSlotDuration(tDateProfile: TimelineDateProfile, dateProfile: DateProfile, dateEnv: DateEnv) {
  const { currentRange } = dateProfile
  let { slotDuration } = tDateProfile

  if (!slotDuration) {
    const labelInterval = ensureLabelInterval(tDateProfile, dateProfile, dateEnv) // will compute if necessary

    // compute based off the label interval
    // find the largest slot duration that is different from labelInterval, but still acceptable
    for (let input of STOCK_SUB_DURATIONS) {
      const trySlotDuration = createDuration(input)
      const slotsPerLabel = wholeDivideDurations(labelInterval, trySlotDuration)
      if (slotsPerLabel !== null && slotsPerLabel > 1 && slotsPerLabel <= MAX_AUTO_SLOTS_PER_LABEL) {
        slotDuration = trySlotDuration
        break
      }
    }

    // only allow the value if it won't exceed the view's # of slots limit
    if (slotDuration) {
      const slotCnt = dateEnv.countDurationsBetween(
        currentRange.start,
        currentRange.end,
        slotDuration,
      )
      if (slotCnt > MAX_AUTO_CELLS) {
        slotDuration = null
      }
    }

    // use the label interval as a last resort
    if (!slotDuration) {
      slotDuration = labelInterval
    }

    tDateProfile.slotDuration = slotDuration
  }

  return slotDuration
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
  tDateProfile: TimelineDateProfile,
  dateProfile: DateProfile,
  dateEnv: DateEnv,
  allOptions: BaseOptionsRefined,
): { formats: any[], units: (string | null)[] } {
  let format1
  let format2
  let unit1: string | null = null
  let unit2: string | null = null
  const { labelInterval } = tDateProfile
  const { currentRange } = dateProfile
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
      format2 || []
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

function buildCellRows(
  tDateProfile: TimelineDateProfile,
  dateEnv: DateEnv,
) {
  let formats = tDateProfile.headerFormats
  let cellRows = formats.map(() => []) // indexed by row,col
  let slotAsDays = asCleanDays(tDateProfile.slotDuration)
  let guessedSlotUnit =
    slotAsDays === 7 ? 'week' :
      slotAsDays === 1 ? 'day' :
        null

  // specifically for navclicks
  let rowUnitsFromFormats = tDateProfile.headerFormatUnits

  // builds cellRows and slotCells
  for (const { key: slotKey, date, range, isMajor } of tDateProfile.slots) {
    const start = range?.start

    for (let row = 0; row < formats.length; row += 1) {
      let format = formats[row]
      let rowCells = cellRows[row]
      let leadingCell = rowCells[rowCells.length - 1]
      let isLastRow = row === formats.length - 1
      let isSuperRow = formats.length > 1 && !isLastRow // more than one row and not the last
      let newCell = null
      let rowUnit = rowUnitsFromFormats[row] || (isLastRow ? guessedSlotUnit : null)
      const key = rowUnit + ':' + slotKey

      if (isSuperRow) {
        let textParts = formatCell(date, start, format, dateEnv)
        if (!leadingCell || (leadingCell.text !== joinDateTimeFormatParts(textParts))) {
          newCell = buildCellObject(key, date, start, isMajor, textParts, rowUnit)
        } else {
          leadingCell.colspan += 1
        }
      } else if (
        !leadingCell ||
        isInt(dateEnv.countDurationsBetween(
          tDateProfile.normalizedRange.start,
          date,
          tDateProfile.labelInterval,
        ))
      ) {
        let textParts = formatCell(date, start, format, dateEnv)
        newCell = buildCellObject(key, date, start, isMajor, textParts, rowUnit)
      } else {
        leadingCell.colspan += 1
      }

      if (newCell) {
        rowCells.push(newCell)
      }
    }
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
  date: PlainMs,
  start: ZonedMs | undefined,
  isMajor: boolean,
  textParts: DateTimeFormatPartWithWeek[],
  rowUnit: string,
): TimelineHeaderCellData {
  const text = joinDateTimeFormatParts(textParts)
  return { key, date, start, isMajor, text, textParts, rowUnit, colspan: 1 } // colspan mutated later
}
