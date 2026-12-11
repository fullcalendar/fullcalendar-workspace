import { CalendarSystem, createCalendarSystem } from './calendar-system'
import type { CmdDateFormatterFunc } from './formatting-interface'
import type { Locale } from './locale'

export interface DateFormattingSettings {
  timeZone: string
  calendarSystem: string
  locale: Locale
  weekTextLong?: string
  weekTextShort?: string
  cmdFormatter?: CmdDateFormatterFunc
}

/*
What formatting needs besides the date: the locale, time zone and calendar, the week text, and the
command formatter a plugin may provide. Separate from DateEnv's week rules, so a change to those
(firstDay, weekNumberCalculation) keeps it, and with it what every formatter has built.
*/
export class DateFormatting {
  timeZone: string
  calendarSystem: CalendarSystem
  locale: Locale
  weekTextLong: string
  weekTextShort: string
  cmdFormatter?: CmdDateFormatterFunc

  // what each formatter built from its options object (its Intl.DateTimeFormats), for these settings
  private builtByOptions = new WeakMap<object, unknown>()

  constructor(settings: DateFormattingSettings) {
    this.timeZone = settings.timeZone
    this.calendarSystem = createCalendarSystem(settings.calendarSystem)
    this.locale = settings.locale
    this.weekTextLong = settings.weekTextLong
    this.weekTextShort = settings.weekTextShort ?? settings.weekTextLong
    this.cmdFormatter = settings.cmdFormatter
  }

  getBuilt<T>(options: object, build: () => T): T {
    let built = this.builtByOptions.get(options) as T | undefined

    if (built === undefined) {
      built = build()
      this.builtByOptions.set(options, built)
    }

    return built
  }
}
