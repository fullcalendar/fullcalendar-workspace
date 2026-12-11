import * as PlainDateFns from 'temporal-polyfill/fns/PlainDate'
import * as CalendarFns from 'temporal-polyfill/fns/Calendar'
import { CalendarSystem } from './calendar-system'
import { DateMarker } from './marker'

/*
Calendars other than the Gregorian, by Temporal. Nothing in the bundles imports this module, so a
Gregorian calendar costs nothing for it, and each calendar's data comes only with its factory (a
later calendar plugin can move this module out whole). Register one to use it:
  registerCalendarSystem('hebrew', createHebrewCalendarSystem)
*/

export function createHebrewCalendarSystem(): CalendarSystem {
  return new TemporalCalendarSystem('hebrew', CalendarFns.getHebrew())
}

export function createIslamicUmmAlQuraCalendarSystem(): CalendarSystem {
  return new TemporalCalendarSystem('islamic-umalqura', CalendarFns.getIslamicUmmAlQura())
}

export function createIslamicCivilCalendarSystem(): CalendarSystem {
  return new TemporalCalendarSystem('islamic-civil', CalendarFns.getIslamicCivil())
}

export function createPersianCalendarSystem(): CalendarSystem {
  return new TemporalCalendarSystem('persian', CalendarFns.getPersian())
}

class TemporalCalendarSystem implements CalendarSystem {
  constructor(
    public id: string,
    private calendar: CalendarFns.Record,
  ) {}

  getMarkerYear(d: DateMarker) {
    return this.toPlainDate(d).year
  }

  getMarkerMonth(d: DateMarker) {
    return this.toPlainDate(d).month - 1
  }

  getMarkerMonthCode(d: DateMarker) {
    return this.toPlainDate(d).monthCode
  }

  getMarkerDay(d: DateMarker) {
    return this.toPlainDate(d).day
  }

  // from the year's first day, adds the months, then the days, then the time, so each rolls over
  arrayToMarker(a: number[]) {
    let date = PlainDateFns.fromFields({ calendar: this.calendar, year: a[0], month: 1, day: 1 })
    date = PlainDateFns.addMonths(date, a[1] || 0)
    date = PlainDateFns.addDays(date, (a[2] ?? 1) - 1)
    return toMarker(date, a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0)
  }

  monthsBetween(d0: DateMarker, d1: DateMarker) {
    return PlainDateFns.diffMonths(
      PlainDateFns.startOfMonth(this.toPlainDate(d0)),
      PlainDateFns.startOfMonth(this.toPlainDate(d1)),
    )
  }

  // from the month's first day, so a day past the new month's end rolls over, as in the Gregorian
  addYearsMonths(d: DateMarker, years: number, months: number) {
    let date = this.toPlainDate(d)
    let monthStart = PlainDateFns.startOfMonth(date)
    monthStart = PlainDateFns.addMonths(PlainDateFns.addYears(monthStart, years), months)
    return toMarker(
      PlainDateFns.addDays(monthStart, date.day - 1),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    )
  }

  private toPlainDate(d: DateMarker): PlainDateFns.Record {
    return PlainDateFns.create(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), this.calendar)
  }
}

// a marker for a date and a time. setUTCFullYear, not Date.UTC, which reads years 0 to 99 as 1900s
function toMarker(date: PlainDateFns.Record, hours: number, minutes: number, seconds: number, ms: number) {
  let isoDate = PlainDateFns.withCalendar(date, CalendarFns.getISO())
  let marker = new Date(0)
  marker.setUTCFullYear(isoDate.year, isoDate.month - 1, isoDate.day)
  marker.setUTCHours(hours, minutes, seconds, ms)
  return marker
}

