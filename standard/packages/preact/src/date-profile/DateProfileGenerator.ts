import { PlainMs, startOfDay, diffWholeWeeks, diffWholeDays, dayOfWeek } from '../datelib/marker'
import { Duration } from '../datelib/duration'
import { DateRange, OpenDateRange, DateRangeInput } from '../datelib/date-range'
import { DateEnv } from '../datelib/env'
import * as dp from './steps'
import { HiddenDays } from './hidden-days'
import { CalendarApiImpl } from '../api/CalendarApiImpl'

export interface DateProfile {
  currentDate: PlainMs
  isValid: boolean
  validRange: OpenDateRange // dates in past/present/future the user can interact with
  renderRange: DateRange // dates that get rendered (even if they're completely blank)
  activeRange: DateRange | null // fetched dates, including extra hours of eligible days
  activeDayRange?: DateRange // civil days when slot hours extend beyond them
  currentRange: DateRange // dates for current interval (TODO: include slotMinTime/slotMaxTime?)
  currentRangeUnit: string
  isRangeAllDay: boolean
  dateIncrement: Duration
  slotMinTime: Duration
  slotMaxTime: Duration
}

export interface DateProfileGeneratorProps extends DateProfileOptions {
  dateProfileGeneratorClass: DateProfileGeneratorClass // not used by DateProfileGenerator itself
  renderRange?: RenderRangeBuilder // the view's (dateProfileRenderRange), for the base class only
  duration: Duration
  durationUnit: string
  usesMinMaxTime: boolean
  dateEnv: DateEnv
  calendarApi: CalendarApiImpl
}

export interface DateProfileOptions {
  slotMinTime: Duration
  slotMaxTime: Duration
  showNonCurrentDates?: boolean
  dayCount?: number
  dateAlignment?: string
  dateIncrement?: Duration
  hiddenDays?: number[]
  weekends?: boolean
  validRangeInput?: DateRangeInput | ((this: CalendarApiImpl, nowDate: Date) => DateRangeInput)
  visibleRangeInput?: DateRangeInput | ((this: CalendarApiImpl, nowDate: Date) => DateRangeInput)
  fixedWeekCount?: boolean
}

// computes the range rendered for a current range (the table views snap to weeks)
export type RenderRangeBuilder = (
  currentRange: DateRange,
  currentRangeUnit: string,
  isRangeAllDay: boolean,
  props: DateProfileGeneratorProps,
) => DateRange

export type DateProfileGeneratorClass = {
  new(props: DateProfileGeneratorProps): DateProfileGenerator
}

/*
Builds a view's date profile. Its methods are steps that a custom class (the internal
dateProfileGeneratorClass view option, set by a plugin's view) may override; each delegates to
steps.ts with `this`, which calls the other steps through it, so overrides apply.
Views supply their render range with the dateProfileRenderRange view option (see the daygrid's table
range), which reaches the base class as `props.renderRange`.
*/
export class DateProfileGenerator { // also used for isHiddenDay
  isHiddenDayHash: boolean[]
  private hiddenDaysObj: HiddenDays | undefined

  constructor(public props: DateProfileGeneratorProps) {
    this.initHiddenDays()
  }

  // the hidden days as a value object, through this generator's methods (so a custom class's overrides
  // apply). for consumers migrating off isHiddenDay/skipHiddenDays (phase 7b, phase 11)
  get hiddenDays(): HiddenDays {
    return this.hiddenDaysObj || (this.hiddenDaysObj = {
      isHidden: (date) => this.isHiddenDay(date),
      skip: (date, inc, isExclusive) => this.skipHiddenDays(date, inc, isExclusive),
      trim: (range) => this.trimHiddenDays(range),
    })
  }

  /* Date Range Computation
  ------------------------------------------------------------------------------------------------------------------*/

  // Builds a structure with info about what the dates/ranges will be for the "prev" view.
  buildPrev(currentDateProfile: DateProfile, currentDate: PlainMs, nowDate: PlainMs, forceToValid?: boolean): DateProfile {
    return dp.buildPrev(this, currentDateProfile, currentDate, nowDate, forceToValid)
  }

  // Builds a structure with info about what the dates/ranges will be for the "next" view.
  buildNext(currentDateProfile: DateProfile, currentDate: PlainMs, nowDate: PlainMs, forceToValid?: boolean): DateProfile {
    return dp.buildNext(this, currentDateProfile, currentDate, nowDate, forceToValid)
  }

  // Builds a structure holding dates/ranges for rendering around the given date.
  // Optional direction param indicates whether the date is being incremented/decremented
  // from its previous value. decremented = -1, incremented = 1 (default).
  build(
    currentDate: PlainMs,
    nowDate: PlainMs,
    direction?,
    forceToValid = true,
    untrimmedValidRange?: OpenDateRange, // buildValidRange's result, already computed
  ): DateProfile {
    return dp.build(this, currentDate, nowDate, direction, forceToValid, untrimmedValidRange)
  }

  // Builds an object with optional start/end properties.
  // Indicates the minimum/maximum dates to display.
  // not responsible for trimming hidden days.
  buildValidRange(nowDate: PlainMs): OpenDateRange {
    return dp.buildValidRange(this, nowDate)
  }

  // Builds a structure with info about the "current" range, the range that is
  // highlighted as being the current month for example.
  // See build() for a description of `direction`.
  // Guaranteed to have `range` and `unit` properties. `duration` is optional.
  buildCurrentRangeInfo(date: PlainMs, direction) {
    return dp.buildCurrentRangeInfo(this, date, direction)
  }

  getFallbackDuration(): Duration {
    return dp.getFallbackDuration(this)
  }

  // Returns a new activeRange to have time values (un-ambiguate)
  // slotMinTime or slotMaxTime causes the range to expand.
  adjustActiveRange(range: DateRange) {
    return dp.adjustActiveRange(this, range)
  }

  // Builds the "current" range when it is specified as an explicit duration.
  // `unit` is the already-computed greatestDurationDenominator unit of duration.
  buildRangeFromDuration(date: PlainMs, direction, duration: Duration, unit) {
    return dp.buildRangeFromDuration(this, date, direction, duration, unit)
  }

  // Builds the "current" range when a dayCount is specified.
  buildRangeFromDayCount(date: PlainMs, direction, dayCount) {
    return dp.buildRangeFromDayCount(this, date, direction, dayCount)
  }

  // Builds a normalized range object for the "visible" range,
  // which is a way to define the currentRange and activeRange at the same time.
  buildCustomVisibleRange(date: PlainMs) {
    return dp.buildCustomVisibleRange(this, date)
  }

  // Computes the range that will represent the element/cells for *rendering*,
  // but which may have voided days/times.
  // not responsible for trimming hidden days.
  buildRenderRange(currentRange: DateRange, currentRangeUnit, isRangeAllDay) {
    return dp.buildRenderRange(this, currentRange, currentRangeUnit, isRangeAllDay)
  }

  // Compute the duration value that should be added/substracted to the current date
  // when a prev/next operation happens.
  buildDateIncrement(fallback): Duration {
    return dp.buildDateIncrement(this, fallback)
  }

  refineRange(rangeInput: DateRangeInput | undefined): DateRange | null {
    return dp.refineRange(this, rangeInput)
  }

  /* Hidden Days
  ------------------------------------------------------------------------------------------------------------------*/

  // Initializes internal variables related to calculating hidden days-of-week
  initHiddenDays() {
    return dp.initHiddenDays(this)
  }

  // Remove days from the beginning and end of the range that are computed as hidden.
  // If the whole range is trimmed off, returns null
  trimHiddenDays(range: DateRange): DateRange | null {
    return dp.trimHiddenDays(this, range)
  }

  // Is the date's day hidden? For a day-of-week index (0-6), see isHiddenDayHash
  isHiddenDay(date: PlainMs): boolean {
    return dp.isHiddenDay(this, date)
  }

  // Incrementing the current day until it is no longer a hidden day, returning a copy.
  // DOES NOT CONSIDER validRange!
  // If the initial value of `date` is not a hidden day, don't do anything.
  // Pass `isExclusive` as `true` if you are dealing with an end date.
  // `inc` defaults to `1` (increment one day forward each time)
  skipHiddenDays(date: PlainMs, inc = 1, isExclusive = false) {
    return dp.skipHiddenDays(this, date, inc, isExclusive)
  }
}

// Utils
// -------------------------------------------------------------------------------------------------

export function computeMajorUnit(dateProfile: DateProfile, dateEnv: DateEnv): string | undefined {
  const { currentRange } = dateProfile

  if (dateProfile.currentRangeUnit === 'year') {
    if (dateEnv.diffWholeYears(currentRange.start, currentRange.end) > 1) {
      return 'year'
    } else {
      return 'month'
    }
  } else if (dateProfile.currentRangeUnit === 'month') {
    if (dateEnv.diffWholeMonths(currentRange.start, currentRange.end) > 1) {
      return 'month'
    }
  } else if (dateProfile.currentRangeUnit === 'week') {
    if (diffWholeWeeks(currentRange.start, currentRange.end) > 1) {
      return 'week'
    }
  } else if (dateProfile.currentRangeUnit === 'day') {
    if (diffWholeDays(currentRange.start, currentRange.end) > 1) {
      return 'day'
    }
  }
}

export function isMajorUnit(dateMarker: PlainMs, majorUnit: string, dateEnv: DateEnv): boolean {
  const isStartOfDay = dateMarker === startOfDay(dateMarker)

  if (isStartOfDay) {
    if (majorUnit === 'year') {
      return !dateEnv.getMonth(dateMarker) && dateEnv.getDay(dateMarker) === 1
    } else if (majorUnit === 'month') {
      return dateEnv.getDay(dateMarker) === 1
    } else if (majorUnit === 'week') {
      return dayOfWeek(dateMarker) === dateEnv.weekDow
    } else if (majorUnit === 'day') {
      return true
    }
  }

  return false
}

// the view's generator: its custom class if it has one
export function buildDateProfileGenerator(props: DateProfileGeneratorProps): DateProfileGenerator {
  let DateProfileGeneratorClass = props.dateProfileGeneratorClass || DateProfileGenerator

  return new DateProfileGeneratorClass(props)
}

// Public ranges stay concrete even when the view has no valid day.
export function getPublicActiveRange(profile: DateProfile): DateRange {
  const { start } = profile.currentRange
  return profile.activeRange || { start, end: start }
}
