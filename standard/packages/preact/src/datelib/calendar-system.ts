import { DateMarker, arrayToMarker, markerToArray } from './marker'

/*
A calendar's fields for markers (which hold the ISO date in their UTC fields). Months are 0-based
ordinals within their year, as in a Date: in a Hebrew leap year, Adar I is month 5 and Adar II is
month 6. An array for arrayToMarker is [year, month, day, hours, minutes, seconds, ms], and values past
their unit roll over into the next (month 12 is the next year's first).
*/
export interface CalendarSystem {
  id: string // as Intl.DateTimeFormat names it
  getMarkerYear(d: DateMarker): number
  getMarkerMonth(d: DateMarker): number
  getMarkerMonthCode(d: DateMarker): string // the same month in every year ('M06' is Adar, or Adar II)
  getMarkerDay(d: DateMarker): number
  arrayToMarker(arr: number[]): DateMarker
  // whole months from the month of one marker to the month of another
  monthsBetween(d0: DateMarker, d1: DateMarker): number
  /*
  Years, keeping the month (by its code: Adar II of a leap year to the next year's Adar), then months.
  A day past the new month's end rolls over into the next, and the time stays
  */
  addYearsMonths(d: DateMarker, years: number, months: number): DateMarker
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
    return d.year
  }

  getMarkerMonth(d: DateMarker) {
    return d.month - 1
  }

  getMarkerMonthCode(d: DateMarker) {
    return d.monthCode
  }

  getMarkerDay(d: DateMarker) {
    return d.day
  }

  arrayToMarker(arr: number[]) {
    return arrayToMarker(arr)
  }

  monthsBetween(d0: DateMarker, d1: DateMarker) {
    return (d1.month - d0.month) + (d1.year - d0.year) * 12
  }

  addYearsMonths(d: DateMarker, years: number, months: number) {
    let a = markerToArray(d)
    a[0] += years
    a[1] += months
    return arrayToMarker(a)
  }
}

registerCalendarSystem('gregory', () => new GregorianCalendarSystem())
