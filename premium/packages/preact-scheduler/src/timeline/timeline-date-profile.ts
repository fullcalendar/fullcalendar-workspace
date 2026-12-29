import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { Duration, DateTimeFormatPartWithWeek } from '@fullcalendar/preact/public-api'
import {
  config, computeVisibleDayRange, DateProfile, asCleanDays, addDays, wholeDivideDurations, PlainMs,
  startOfDay, createDuration, DateEnv, diffWholeDays, computeActiveRange, addMs, createFormatter, greatestDurationDenominator,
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
  slotPrecision: BaseOptionsRefined['slotPrecision']
  roundIndicator: boolean
  slotsPerLabel: number
  headerFormats: any
  headerFormatUnits: (string | null)[]
  isTimeScale: boolean
  largeUnit: string
  snapDuration: Duration
  snapsPerSlot: number
  normalizedRange: DateRange // snaps to unit. adds in slotMinTime/slotMaxTime
  slots: TimelineSlot[] // the visible ones
  edgeHours?: DateRange // expanded first and last days, for precise timed events on a date axis
  dayBounds?: DateRange | null // active dates clipped to the view
  usesVisibleDayGroups?: boolean
  snapDiffToIndex: number[] // for single and fractional day slots
  snapCnt: number
  slotCnt: number
  cellRows: TimelineHeaderCellData[][]
}

export interface TimelineSlot {
  key: string // for React and the virtualizers
  date: PlainMs
  endDate?: PlainMs // exclusive, day axes only
  activeDate?: PlainMs | null // first pickable date, for hooks and nav links
  days?: PlainMs[] // visible dates in a multi-day slot
  range?: ZonedRange // its moments. Only on timed axes, where the same `date` can come twice
  isMajor: boolean
}

export interface TimelineHeaderCellData {
  key: string // rowUnit + the slot's key

  date: PlainMs
  activeDate?: PlainMs | null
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
    slotPrecision: allOptions.slotPrecision,
    roundIndicator: allOptions.slotPrecision === 'slot' && allOptions.nowIndicatorSnap === 'auto',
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

  let rawSnapDuration = allOptions.snapDuration
  let snapDuration
  let snapsPerSlot

  if (rawSnapDuration) {
    snapDuration = createDuration(rawSnapDuration)
    snapsPerSlot = wholeDivideDurations(tDateProfile.slotDuration, snapDuration)
    // ^ TODO: warning if not whole?
  }

  if (!snapsPerSlot || (!tDateProfile.isTimeScale && !isInt(snapDuration.days))) {
    snapDuration = tDateProfile.slotDuration
    snapsPerSlot = 1
  }

  tDateProfile.snapDuration = snapDuration
  tDateProfile.snapsPerSlot = snapsPerSlot

  // TODO: why not use normalizeRange!?
  let normalizedStart = normalizeDate(dateProfile.renderRange.start, tDateProfile, dateEnv)
  let normalizedEnd = dateProfile.renderRange.end

  // apply slotMinTime/slotMaxTime
  // TODO: View should be responsible.
  if (tDateProfile.isTimeScale) {
    normalizedStart = dateEnv.add(normalizedStart, dateProfile.slotMinTime)
    normalizedEnd = dateEnv.add(
      addDays(normalizedEnd, -1),
      dateProfile.slotMaxTime,
    )
  }

  tDateProfile.normalizedRange = { start: normalizedStart, end: normalizedEnd }

  const majorUnit = computeMajorUnit(dateProfile, dateEnv)
  const buildSlot = (key: string, date: PlainMs, range?: ZonedRange): TimelineSlot => ({
    key, date, range, isMajor: isMajorUnit(date, majorUnit, dateEnv),
  })

  if (tDateProfile.isTimeScale) {
    const bounds = tDateProfile.dayBounds = computeActiveRange(dateProfile, false)
    const start = bounds && dateEnv.zone.toZoned(bounds.start)
    const end = bounds && dateEnv.zone.toZoned(bounds.end)
    tDateProfile.snapDiffToIndex = []
    tDateProfile.slots = buildTimeAxis(
      buildDayWindows(tDateProfile.normalizedRange, dateProfile, dateProfileGenerator),
      tDateProfile.slotDuration,
      dateEnv,
    ).map((range) => {
      const slot = buildSlot(String(range.start), dateEnv.zone.toPlain(range.start), range)
      slot.activeDate = bounds && range.end > start && range.start < end
        ? dateEnv.zone.toPlain(Math.max(start, range.start) as ZonedMs)
        : null
      return slot
    })
  } else {
    buildDaySlots(tDateProfile, dateProfile, dateEnv, dateProfileGenerator, buildSlot)
  }

  tDateProfile.slotCnt = tDateProfile.slots.length
  tDateProfile.snapCnt = tDateProfile.slotCnt * tDateProfile.snapsPerSlot
  tDateProfile.slotsPerLabel = wholeDivideDurations(tDateProfile.labelInterval, tDateProfile.slotDuration)
  tDateProfile.cellRows = buildCellRows(tDateProfile, dateEnv)

  return tDateProfile
}

// Day slots own the drawing scale. Snaps subdivide these columns only when resolving hits.
function buildDaySlots(
  axis: TimelineDateProfile,
  profile: DateProfile,
  dateEnv: DateEnv,
  generator: DateProfileGenerator,
  buildSlot: (key: string, date: PlainMs) => TimelineSlot,
) {
  const { slotDuration, normalizedRange } = axis
  const { days, months, years } = slotDuration
  const multiDay = !months && !years && days > 1 && isInt(days)
  // In v7, seven-day multiples keep their calendar span, even without explicit week alignment.
  const group = axis.usesVisibleDayGroups = multiDay && !slotDuration.specifiedWeeks && days % 7 !== 0
  const bounds = axis.dayBounds = computeActiveRange(profile, true)
  if (profile.activeDayRange && (axis.slotPrecision === 'time' || axis.slotPrecision === 'slot')) {
    axis.edgeHours = profile.activeRange
  }
  const slots: TimelineSlot[] = []
  const table: number[] = []
  let date = normalizedRange.start

  while (date < profile.renderRange.end) {
    const start = date
    const visible: PlainMs[] = []
    let first: PlainMs | null = null
    let activeDate: PlainMs | null = null
    const limit = group ? profile.renderRange.end : dateEnv.add(start, slotDuration)
    if (limit <= start) {
      throw new Error('slotDuration must advance the timeline')
    }

    for (; date < limit; date = addDays(date, 1)) {
      if (!generator.isHiddenDay(date)) {
        first ??= date
        if (bounds && rangeContainsMarker(bounds, date)) {
          activeDate ??= date
        }
        if (multiDay) {
          visible.push(date)
          if (group && visible.length === days) {
            date = addDays(date, 1)
            break
          }
        } else if (activeDate != null || !bounds || date >= bounds.end) {
          break
        }
      }
    }

    if (!group) {
      date = limit
    }
    if (!multiDay && !months && !years) {
      table.push(first == null ? slots.length - 0.5 : slots.length)
    }
    if (first != null) {
      const slotDate = group ? first : start
      const slot = buildSlot(markerKey(slotDate), slotDate)
      slot.endDate = date
      slot.activeDate = activeDate
      if (multiDay) {
        slot.days = visible
      }
      slots.push(slot)
    }
  }

  axis.slots = slots
  axis.snapDiffToIndex = table
  if (axis.largeUnit || months || years) {
    normalizedRange.end = date
  }
}

// the visible hours of each day. Those past midnight (slotMaxTime: '26:00') end with a window on the next day
// A visible day can reach into a hidden one. Pick the latest owner to avoid counting shared hours twice.
function windowEnd(date: PlainMs, profile: DateProfile, generator: DateProfileGenerator): PlainMs | null {
  const { renderRange, slotMinTime, slotMaxTime } = profile
  let day = Math.min(startOfDay(addMs(date, -slotMinTime.milliseconds)), startOfDay(addMs(renderRange.end, -1))) as PlainMs
  while (day >= startOfDay(renderRange.start) && day + slotMaxTime.milliseconds > date) {
    if (!generator.isHiddenDay(day)) {
      return addMs(day, slotMaxTime.milliseconds)
    }
    day = addDays(day, -1)
  }
  return null
}

function buildDayWindows(normalizedRange: DateRange, profile: DateProfile, generator: DateProfileGenerator): DateRange[] {
  const windows: DateRange[] = []
  for (let start = normalizedRange.start; start < normalizedRange.end; start = addDays(start, 1)) {
    const end = windowEnd(start, profile, generator)
    if (end != null) {
      windows.push({ start, end: Math.min(addDays(start, 1), end, normalizedRange.end) as PlainMs })
    }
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

// Day axes keep the indicator on civil dates. Timed axes include their overnight hours.
export function isNowInTimelineRange(nowDate: PlainMs, axis: TimelineDateProfile): boolean {
  const bounds = axis.edgeHours || axis.dayBounds
  return Boolean(bounds && rangeContainsMarker(bounds, nowDate))
}

export function normalizeRange(range: DateRange, tDateProfile: TimelineDateProfile, dateEnv: DateEnv): DateRange {
  if (!tDateProfile.isTimeScale && tDateProfile.slotPrecision !== 'time' && tDateProfile.slotPrecision !== 'slot') {
    range = computeVisibleDayRange(range)

    if (tDateProfile.largeUnit && tDateProfile.slotPrecision !== 'day') {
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
  return tDateProfile.isTimeScale
    ? windowEnd(date, dateProfile, dateProfileGenerator) != null
    : !dateProfileGenerator.isHiddenDay(date)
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
  let slotIndex = 0
  for (const { key: slotKey, date, range, isMajor, activeDate } of tDateProfile.slots) {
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
        (tDateProfile.usesVisibleDayGroups
          ? slotIndex % tDateProfile.slotsPerLabel === 0
          : isInt(dateEnv.countDurationsBetween(tDateProfile.normalizedRange.start, date, tDateProfile.labelInterval)))
      ) {
        let textParts = formatCell(date, start, format, dateEnv)
        newCell = buildCellObject(key, date, start, isMajor, textParts, rowUnit)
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
  date: PlainMs,
  start: ZonedMs | undefined,
  isMajor: boolean,
  textParts: DateTimeFormatPartWithWeek[],
  rowUnit: string,
): TimelineHeaderCellData {
  const text = joinDateTimeFormatParts(textParts)
  return { key, date, start, isMajor, text, textParts, rowUnit, colspan: 1 } // colspan mutated later
}
