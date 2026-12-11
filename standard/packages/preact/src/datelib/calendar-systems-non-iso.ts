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

  markerToArray(d: DateMarker) {
    let date = this.toPlainDate(d)

    return [
      date.year,
      date.month - 1,
      date.day,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ]
  }

  // from the year's first day, adds the months, then the days, then the time, so each rolls over
  arrayToMarker(a: number[]) {
    let date = PlainDateFns.fromFields({ calendar: this.calendar, year: a[0], month: 1, day: 1 })
    date = PlainDateFns.addMonths(date, a[1] || 0)
    date = PlainDateFns.addDays(date, (a[2] ?? 1) - 1)

    let isoDate = PlainDateFns.withCalendar(date, CalendarFns.getISO())

    return new Date(Date.UTC(
      isoDate.year,
      isoDate.month - 1,
      isoDate.day,
      a[3] || 0,
      a[4] || 0,
      a[5] || 0,
      a[6] || 0,
    ))
  }

  monthsBetween(d0: DateMarker, d1: DateMarker) {
    return PlainDateFns.diffMonths(
      PlainDateFns.startOfMonth(this.toPlainDate(d0)),
      PlainDateFns.startOfMonth(this.toPlainDate(d1)),
    )
  }

  private toPlainDate(d: DateMarker): PlainDateFns.Record {
    return PlainDateFns.create(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), this.calendar)
  }
}
