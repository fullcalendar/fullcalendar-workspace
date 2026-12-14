import * as PlainDateFns from 'temporal-polyfill/fns/PlainDate'
import * as CalendarFns from 'temporal-polyfill/fns/Calendar'
import { CalendarSystem } from './calendar-system'
import { PlainMs, addMs, arrayToMarker, markerToArray, timeAsMs } from './marker'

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

  getMarkerYear(d: PlainMs) {
    return this.toPlainDate(d).year
  }

  getMarkerMonth(d: PlainMs) {
    return this.toPlainDate(d).month - 1
  }

  getMarkerMonthCode(d: PlainMs) {
    return this.toPlainDate(d).monthCode
  }

  getMarkerDay(d: PlainMs) {
    return this.toPlainDate(d).day
  }

  // from the year's first day, adds the months, then the days, then the time, so each rolls over
  arrayToMarker(a: number[]) {
    let date = PlainDateFns.fromFields({ calendar: this.calendar, year: a[0], month: 1, day: 1 })
    date = PlainDateFns.addMonths(date, a[1] || 0)
    date = PlainDateFns.addDays(date, (a[2] ?? 1) - 1)
    return toMarker(date, (((a[3] || 0) * 60 + (a[4] || 0)) * 60 + (a[5] || 0)) * 1000 + (a[6] || 0))
  }

  monthsBetween(d0: PlainMs, d1: PlainMs) {
    return PlainDateFns.diffMonths(
      PlainDateFns.startOfMonth(this.toPlainDate(d0)),
      PlainDateFns.startOfMonth(this.toPlainDate(d1)),
    )
  }

  // from the month's first day, so a day past the new month's end rolls over, as in the Gregorian
  addYearsMonths(d: PlainMs, years: number, months: number) {
    let date = this.toPlainDate(d)
    let monthStart = PlainDateFns.startOfMonth(date)
    monthStart = PlainDateFns.addMonths(PlainDateFns.addYears(monthStart, years), months)
    return toMarker(PlainDateFns.addDays(monthStart, date.day - 1), timeAsMs(d))
  }

  private toPlainDate(d: PlainMs): PlainDateFns.Record {
    let [year, month, day] = markerToArray(d)
    return PlainDateFns.create(year, month + 1, day, this.calendar)
  }
}

// a marker for a date (in any calendar) and a time, which rolls over past a day
function toMarker(date: PlainDateFns.Record, timeMs: number): PlainMs {
  let { year, month, day } = PlainDateFns.withCalendar(date, CalendarFns.getISO())
  return addMs(arrayToMarker([year, month - 1, day]), timeMs)
}
