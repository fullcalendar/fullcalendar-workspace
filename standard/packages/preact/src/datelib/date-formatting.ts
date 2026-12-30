import { CalendarSystem, CalendarSystemInput, resolveCalendarSystem } from './calendar-system'
import type { CmdDateFormatterFunc } from './formatting-interface'
import type { Locale } from './locale'

export interface DateFormattingSettings {
  timeZone: string
  calendarSystem?: CalendarSystemInput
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
  formatCalendarId?: string
  locale: Locale
  weekTextLong: string
  weekTextShort: string
  cmdFormatter?: CmdDateFormatterFunc

  /*
  What each formatter built for these settings (its Intl.DateTimeFormats). Keyed by the formatter,
  not its options object, which may change in place; a changed object makes a new formatter.
  */
  private builtByFormatter = new WeakMap<object, unknown>()

  constructor(settings: DateFormattingSettings) {
    this.timeZone = settings.timeZone
    this.calendarSystem = resolveCalendarSystem(settings.calendarSystem)
    if (settings.calendarSystem !== undefined) {
      this.formatCalendarId = this.calendarSystem.id
    }
    this.locale = settings.locale
    this.weekTextLong = settings.weekTextLong
    this.weekTextShort = settings.weekTextShort ?? settings.weekTextLong
    this.cmdFormatter = settings.cmdFormatter
  }

  getBuilt<T>(formatter: object, build: () => T): T {
    let built = this.builtByFormatter.get(formatter) as T | undefined

    if (built === undefined) {
      built = build()
      this.builtByFormatter.set(formatter, built)
    }

    return built
  }
}
