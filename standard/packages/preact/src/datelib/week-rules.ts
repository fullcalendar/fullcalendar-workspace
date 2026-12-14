import { DayMarker, PlainMs, addDays, arrayToMarker, dayOfWeek, diffDays, startOfDay } from './marker'

export type WeekNumberCalculation = 'local' | 'ISO' | ((m: Date) => number)

export interface WeekRules {
  dow: number // which day begins the week
  doy: number // which day must be within the year, for computing the first week number
  numberFunc?: (date: Date) => number // computes the week number instead
}

export function buildWeekRules(
  localeWeek: { dow: number, doy: number },
  weekNumberCalculation?: WeekNumberCalculation,
  firstDay?: number, // will override what the locale wants
): WeekRules {
  let { dow, doy } = weekNumberCalculation === 'ISO' ? { dow: 1, doy: 4 } : localeWeek

  return {
    dow: typeof firstDay === 'number' ? firstDay : dow,
    doy,
    numberFunc: typeof weekNumberCalculation === 'function' ? weekNumberCalculation : undefined,
  }
}

// pure day math: a week's days are the same in every calendar
export function startOfWeek(m: PlainMs, { dow }: WeekRules): DayMarker {
  let day = startOfDay(m)
  return addDays(day, -((dayOfWeek(day) - dow + 7) % 7))
}

export function weekOfYear(m: PlainMs, rules: WeekRules): number {
  let y = new Date(m).getUTCFullYear()
  let w = weekOfGivenYear(m, y, rules)

  if (w < 1) {
    return weekOfGivenYear(m, y - 1, rules)
  }

  let nextW = weekOfGivenYear(m, y + 1, rules)
  if (nextW >= 1) {
    return Math.min(w, nextW)
  }

  return w
}

function weekOfGivenYear(m: PlainMs, year: number, rules: WeekRules): number {
  let firstWeekStart = arrayToMarker([year, 0, 1 + firstWeekOffset(year, rules)])
  let days = Math.round(diffDays(firstWeekStart, startOfDay(m)))

  return Math.floor(days / 7) + 1 // zero-indexed
}

// start-of-first-week - start-of-year
function firstWeekOffset(year: number, { dow, doy }: WeekRules): number {
  // first-week day -- which january is always in the first week (4 for iso, 1 for other)
  let fwd = 7 + dow - doy

  // first-week day local weekday -- which local weekday is fwd
  let fwdlw = (7 + dayOfWeek(arrayToMarker([year, 0, fwd])) - dow) % 7

  return -fwdlw + fwd - 1
}
