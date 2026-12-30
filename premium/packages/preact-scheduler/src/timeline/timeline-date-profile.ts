import { BaseOptionsRefined } from '@fullcalendar/core/protected-api'
import { DateTimeFormatPartWithWeek } from '@fullcalendar/preact/public-api'
import {
  addDays, addMs, computeActiveRange, computeMajorUnit, computeVisibleDayRange, DateEnv, DateProfile,
  DateProfileGenerator, DateRange, isInt, isMajorUnit, markerKey, PlainMs, rangeContainsMarker,
  startOfDay, ZonedMs, ZonedRange,
} from '@fullcalendar/preact/protected-api'
import { buildTimeAxis } from './timeline-time-axis'
import { resolveSlotOptions, SlotOptions } from './slot-options'
import { buildHeaderRows, resolveHeaderFormats } from './header-formats'

export interface TimelineDateProfile extends SlotOptions {
  headerFormats: ReturnType<typeof resolveHeaderFormats>['headerFormats']
  headerFormatUnits: (string | null)[]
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
  slotStart: number
  colspan: number
}

export function buildTimelineDateProfile(
  dateProfile: DateProfile,
  dateEnv: DateEnv,
  allOptions: BaseOptionsRefined,
  dateProfileGenerator: DateProfileGenerator,
): TimelineDateProfile {
  const options = resolveSlotOptions(dateProfile.currentRange, dateEnv, allOptions)
  const formats = resolveHeaderFormats(options.labelInterval, dateProfile.currentRange, dateEnv, allOptions)
  const { renderRange, slotMinTime, slotMaxTime } = dateProfile
  const { isTimeScale, largeUnit, slotDuration } = options
  const dayBounds = computeActiveRange(dateProfile, !isTimeScale)
  const majorUnit = computeMajorUnit(dateProfile, dateEnv)
  const buildSlot = (key: string, date: PlainMs, range?: ZonedRange): TimelineSlot => ({
    key, date, range, isMajor: isMajorUnit(date, majorUnit, dateEnv),
  })

  let normalizedRange: DateRange
  let slots: TimelineSlot[]
  let snapDiffToIndex: number[] = []
  let usesVisibleDayGroups: boolean | undefined
  let edgeHours: DateRange | undefined

  if (isTimeScale) {
    normalizedRange = {
      start: dateEnv.add(renderRange.start, slotMinTime),
      end: dateEnv.add(addDays(renderRange.end, -1), slotMaxTime),
    }
    const start = dayBounds && dateEnv.zone.toZoned(dayBounds.start)
    const end = dayBounds && dateEnv.zone.toZoned(dayBounds.end)
    slots = buildTimeAxis(
      buildDayWindows(normalizedRange, dateProfile, dateProfileGenerator),
      slotDuration,
      dateEnv,
    ).map((range) => {
      const slot = buildSlot(String(range.start), dateEnv.zone.toPlain(range.start), range)
      slot.activeDate = dayBounds && range.end > start && range.start < end
        ? dateEnv.zone.toPlain(Math.max(start, range.start) as ZonedMs)
        : null
      return slot
    })
  } else {
    const dayStart = startOfDay(renderRange.start)
    const start = largeUnit ? dateEnv.startOf(dayStart, largeUnit) : dayStart
    const result = buildDaySlots(start, renderRange.end, dayBounds, options, dateEnv, dateProfileGenerator, buildSlot)
    normalizedRange = { start, end: result.end }
    slots = result.slots
    snapDiffToIndex = result.table
    usesVisibleDayGroups = result.group
    if (dateProfile.activeDayRange && (options.slotPrecision === 'time' || options.slotPrecision === 'slot')) {
      edgeHours = dateProfile.activeRange
    }
  }

  return {
    ...options, ...formats, normalizedRange, slots, dayBounds, edgeHours, snapDiffToIndex, usesVisibleDayGroups,
    slotCnt: slots.length,
    snapCnt: slots.length * options.snapsPerSlot,
    cellRows: buildHeaderRows(slots, formats, options, normalizedRange.start, usesVisibleDayGroups, dateEnv),
  }
}

// Day slots own the drawing scale. Snaps subdivide these columns only when resolving hits.
function buildDaySlots(
  date: PlainMs,
  end: PlainMs,
  bounds: DateRange | null,
  { slotDuration, largeUnit }: SlotOptions,
  dateEnv: DateEnv,
  generator: DateProfileGenerator,
  buildSlot: (key: string, date: PlainMs) => TimelineSlot,
) {
  const { days, months, years } = slotDuration
  const multiDay = !months && !years && days > 1 && isInt(days)
  // In v7, seven-day multiples keep their calendar span, even without explicit week alignment.
  const group = multiDay && !slotDuration.specifiedWeeks && days % 7 !== 0
  const slots: TimelineSlot[] = []
  const table: number[] = []

  while (date < end) {
    const start = date
    const visible: PlainMs[] = []
    let first: PlainMs | null = null
    let activeDate: PlainMs | null = null
    const limit = group ? end : dateEnv.add(start, slotDuration)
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

  return { slots, table, group, end: largeUnit || months || years ? date : end }
}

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

// Timed axes and date axes with explicit time or slot precision include overnight hours.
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
