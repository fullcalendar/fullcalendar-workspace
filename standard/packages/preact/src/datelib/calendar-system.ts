import type { CalendarSystem as CalendarSystemHandle } from '@fullcalendar/core/protected-api'
import { PlainMs, arrayToMarker, markerToArray } from './marker'
import { padStart } from './utils'

/*
A calendar's fields for markers. Months are 0-based
ordinals within their year, as in a Date: in a Hebrew leap year, Adar I is month 5 and Adar II is
month 6. An array for arrayToMarker is [year, month, day, hours, minutes, seconds, ms], and values past
their unit roll over into the next (month 12 is the next year's first).
*/
export interface CalendarSystem {
  id: string // as Intl.DateTimeFormat names it
  getMarkerYear(d: PlainMs): number
  getMarkerMonth(d: PlainMs): number
  getMarkerMonthCode(d: PlainMs): string // the same month in every year ('M06' is Adar, or Adar II)
  getMarkerDay(d: PlainMs): number
  arrayToMarker(arr: number[]): PlainMs
  // whole months from the month of one marker to the month of another
  monthsBetween(d0: PlainMs, d1: PlainMs): number
  /*
  Years, keeping the month (by its code: Adar II of a leap year to the next year's Adar), then months.
  A day past the new month's end rolls over into the next, and the time stays
  */
  addYearsMonths(d: PlainMs, years: number, months: number): PlainMs
}

export type CalendarSystemInput = string | CalendarSystemHandle

// Optional script-tag bundles and separate connectors must recognize each other's handles.
export const systemKey = Symbol.for('fullcalendar.calendarSystem.v1')

// Only the optional global script registers systems. ESM callers pass handles directly.
const registeredSystems = new Map<string, CalendarSystemHandle>()

export function registerCalendarSystems(systems: CalendarSystemHandle[]) {
  for (const system of systems) {
    registeredSystems.set(system.id, system)
  }
}

export function resolveCalendarSystem(input: CalendarSystemInput | undefined): CalendarSystem {
  if (input === undefined || input === 'gregory') {
    return gregory
  }
  if (input === 'iso8601') {
    return iso
  }
  const handle = typeof input === 'string' ? registeredSystems.get(input) : input
  const system = (handle as unknown as { [systemKey]: CalendarSystem })?.[systemKey]
  if (!system) {
    const id = typeof input === 'string' ? ` "${input}"` : ''
    throw new Error(`Invalid calendarSystem${id}. Use "gregory", "iso8601", a named import from your connector's calendar-systems entry, or load calendar-systems/global.js before using an alternate ID.`)
  }
  return system
}

class GregorianCalendarSystem implements CalendarSystem {
  constructor(readonly id: string) {}

  getMarkerYear(d: PlainMs) {
    return new Date(d).getUTCFullYear()
  }

  getMarkerMonth(d: PlainMs) {
    return new Date(d).getUTCMonth()
  }

  getMarkerMonthCode(d: PlainMs) {
    return `M${padStart(this.getMarkerMonth(d) + 1, 2)}`
  }

  getMarkerDay(d: PlainMs) {
    return new Date(d).getUTCDate()
  }

  arrayToMarker(arr: number[]) {
    return arrayToMarker(arr)
  }

  monthsBetween(d0: PlainMs, d1: PlainMs) {
    return (this.getMarkerMonth(d1) - this.getMarkerMonth(d0)) +
      (this.getMarkerYear(d1) - this.getMarkerYear(d0)) * 12
  }

  addYearsMonths(d: PlainMs, years: number, months: number) {
    let a = markerToArray(d)
    a[0] += years
    a[1] += months
    return arrayToMarker(a)
  }
}

const gregory = new GregorianCalendarSystem('gregory')
const iso = new GregorianCalendarSystem('iso8601')
