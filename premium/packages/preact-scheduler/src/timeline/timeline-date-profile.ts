import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { Duration, DateTimeFormatPartWithWeek } from '@fullcalendar/preact/public-api'
import {
  config, computeVisibleDayRange, DateProfile, asCleanDays, addDays, wholeDivideDurations, DateMarker,
  startOfDay, createDuration, DateEnv, diffWholeDays, asRoughMs, createFormatter, greatestDurationDenominator,
  asRoughMinutes, padStart, asRoughSeconds, DateRange, isInt, DateProfileGenerator,
  computeMajorUnit,
  isMajorUnit,
  warn,
  rangeContainsMarker,
  joinDateTimeFormatParts,
  markersEqual, compareMarkers, wallClockMs,
  markerKey,
} from '@fullcalendar/preact/protected-api'
import { buildTimelineTimeAxis, TimelineTimeAxis } from './timeline-time-axis'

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
  // Canonical source for timed slot identity, offsets, and per-slot instant boundaries.
  // slotDates/slotKeys are hydrated from it. Null for whole-day axes.
  timeAxis: TimelineTimeAxis | null
  slotDates: DateMarker[]
  // Stable per-slot identity for React keys and virtualizers. Aligned 1:1 with slotDates.
  // For timed axes, includes the timezone offset so repeated civil times during DST
  // fall-back stay distinct.
  slotKeys: string[]
  slotDatesMajor: boolean[]
  snapDiffToIndex: number[] // only used by the civil day-axis coverage path. empty for timed axes
  snapCnt: number
  slotCnt: number
  cellRows: TimelineHeaderCellData[][]
}

export interface TimelineHeaderCellData {
  key: string // rowUnit + the slot's slotKey. stable identity for virtualizers and React keys

  date: DateMarker
  startMs: number | null // exact instant for timed-axis cells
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
  // Timed axes slice/position in instant (epoch-ms) space and are sourced from a canonical
  // epoch-driven builder. Whole-day axes stay in civil space and keep the
  // dateEnv.add/dateEnv.countDurationsBetween arithmetic below.
  tDateProfile.timeAxis = tDateProfile.isTimeScale
    ? buildTimelineTimeAxis({
      normalizedRange: tDateProfile.normalizedRange,
      slotDuration: tDateProfile.slotDuration,
      snapDuration: tDateProfile.snapDuration,
      timeWindowMs,
      dateEnv,
      isDateVisible: (date) => isValidDate(date, tDateProfile, dateProfile, dateProfileGenerator),
    })
    : null

  let slotDates: DateMarker[] = []
  let slotKeys: string[]
  let majorUnit = computeMajorUnit(dateProfile, dateEnv)

  if (tDateProfile.timeAxis) {
    slotDates = tDateProfile.timeAxis.slots.map((slot) => slot.date)
    slotKeys = tDateProfile.timeAxis.slots.map((slot) => slot.key)
  } else {
    let date = normalizedStart

    while (compareMarkers(date, normalizedEnd) < 0) {
      if (isValidDate(date, tDateProfile, dateProfile, dateProfileGenerator)) {
        slotDates.push(date)
      }
      date = dateEnv.add(date, tDateProfile.slotDuration)
    }

    slotKeys = slotDates.map((slotDate) => markerKey(slotDate))
  }

  tDateProfile.slotDates = slotDates
  tDateProfile.slotKeys = slotKeys
  tDateProfile.slotDatesMajor = slotDates.map((slotDate) => isMajorUnit(slotDate, majorUnit, dateEnv))

  if (tDateProfile.timeAxis) {
    // visible slots are the authority for timed-axis geometry. a DST-transition day is not
    // necessarily divisible by slotDuration, so slotCnt must NOT be derived from snap counts
    tDateProfile.snapDiffToIndex = [] // only consulted by the civil day-axis coverage path
    tDateProfile.snapCnt = tDateProfile.timeAxis.slots.length * tDateProfile.snapsPerSlot
    tDateProfile.slotCnt = tDateProfile.timeAxis.slots.length
  } else {
    let snapIndex = -1
    const snapDiffToIndex = []
    let date = normalizedStart

    while (compareMarkers(date, normalizedEnd) < 0) {
      if (isValidDate(date, tDateProfile, dateProfile, dateProfileGenerator)) {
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

  tDateProfile.cellRows = buildCellRows(tDateProfile, dateEnv, majorUnit)
  tDateProfile.slotsPerLabel = wholeDivideDurations(tDateProfile.labelInterval, tDateProfile.slotDuration)

  return tDateProfile
}

/*
snaps to appropriate unit
*/
export function normalizeDate(date: DateMarker, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): DateMarker {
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
export function isNowInTimelineRange(nowDate: DateMarker, dateProfile: DateProfile, tDateProfile: TimelineDateProfile): boolean {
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
      if (!markersEqual(range.end, dayRange.end) || compareMarkers(range.end, range.start) <= 0) {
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
  date: DateMarker,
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
    let timeMs = wallClockMs(date) - wallClockMs(day)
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
  majorUnit: string,
) {
  let slotDates = tDateProfile.slotDates
  const timeSlots = tDateProfile.timeAxis?.slots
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
  for (let i = 0; i < (timeSlots?.length ?? slotDates.length); i += 1) {
    const timeSlot = timeSlots?.[i]
    let date = timeSlot?.date ?? slotDates[i]
    const startMs = timeSlot?.startMs ?? null

    for (let row = 0; row < formats.length; row += 1) {
      let format = formats[row]
      let rowCells = cellRows[row]
      let leadingCell = rowCells[rowCells.length - 1]
      let isLastRow = row === formats.length - 1
      let isSuperRow = formats.length > 1 && !isLastRow // more than one row and not the last
      let isMajor = isMajorUnit(date, majorUnit, dateEnv)
      let newCell = null
      let rowUnit = rowUnitsFromFormats[row] || (isLastRow ? guessedSlotUnit : null)
      const key = rowUnit + ':' + (timeSlot?.key ?? tDateProfile.slotKeys[i])

      if (isSuperRow) {
        let textParts = formatCell(date, startMs, format, dateEnv)
        if (!leadingCell || (leadingCell.text !== joinDateTimeFormatParts(textParts))) {
          newCell = buildCellObject(key, date, startMs, isMajor, textParts, rowUnit)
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
        let textParts = formatCell(date, startMs, format, dateEnv)
        newCell = buildCellObject(key, date, startMs, isMajor, textParts, rowUnit)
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

/*
startMs is null for every cell of a non-timed timeline (slot unit of day or coarser),
where cells are civil dates without an exact instant. Timed-axis cells always carry one,
keeping their labels fold-correct during DST. Passing undefined lets DateEnv resolve the
marker first-occurrence — the occurrence choice can't affect a date-only label.
*/
function formatCell(
  date: DateMarker,
  startMs: number | null,
  format: any,
  dateEnv: DateEnv,
): DateTimeFormatPartWithWeek[] {
  return dateEnv.formatToParts(date, format, {
    instantMs: startMs ?? undefined,
  })
}

function buildCellObject(
  key: string,
  date: DateMarker,
  startMs: number | null,
  isMajor: boolean,
  textParts: DateTimeFormatPartWithWeek[],
  rowUnit: string,
): TimelineHeaderCellData {
  const text = joinDateTimeFormatParts(textParts)
  return { key, date, startMs, isMajor, text, textParts, rowUnit, colspan: 1 } // colspan mutated later
}
