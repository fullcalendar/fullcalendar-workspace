import { DateMarker, arrayToUtcDate, dateToUtcArray } from './marker'

/*
A calendar's fields for markers (which hold the ISO date in their UTC fields). Months are 0-based
ordinals within their year, as in a Date: in a Hebrew leap year, Adar I is month 5 and Adar II is
month 6. Arrays are [year, month, day, hours, minutes, seconds, ms], and values past their unit roll
over into the next (month 12 is the next year's first).
*/
export interface CalendarSystem {
  id: string // as Intl.DateTimeFormat names it
  getMarkerYear(d: DateMarker): number
  getMarkerMonth(d: DateMarker): number
  getMarkerMonthCode(d: DateMarker): string // the same month in every year ('M06' is Adar, or Adar II)
  getMarkerDay(d: DateMarker): number
  arrayToMarker(arr: number[]): DateMarker
  markerToArray(d: DateMarker): number[]
  // whole months from the month of one marker to the month of another
  monthsBetween(d0: DateMarker, d1: DateMarker): number
}

type CalendarSystemFactory = () => CalendarSystem

let calendarSystemFactories: { [id: string]: CalendarSystemFactory } = {}

export function registerCalendarSystem(id: string, factory: CalendarSystemFactory) {
  calendarSystemFactories[id] = factory
}

export function createCalendarSystem(id: string): CalendarSystem {
  return calendarSystemFactories[id]()
}

class GregorianCalendarSystem implements CalendarSystem {
  id = 'gregory'

  getMarkerYear(d: DateMarker) {
    return d.getUTCFullYear()
  }

  getMarkerMonth(d: DateMarker) {
    return d.getUTCMonth()
  }

  getMarkerMonthCode(d: DateMarker) {
    return 'M' + String(d.getUTCMonth() + 1).padStart(2, '0')
  }

  getMarkerDay(d: DateMarker) {
    return d.getUTCDate()
  }

  arrayToMarker(arr) {
    return arrayToUtcDate(arr)
  }

  markerToArray(marker) {
    return dateToUtcArray(marker)
  }

  monthsBetween(d0: DateMarker, d1: DateMarker) {
    return (d1.getUTCMonth() - d0.getUTCMonth()) +
      (d1.getUTCFullYear() - d0.getUTCFullYear()) * 12
  }
}

registerCalendarSystem('gregory', () => new GregorianCalendarSystem())
