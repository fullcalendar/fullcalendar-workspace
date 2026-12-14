import { DateEnv } from './env'
import { DateFormatting } from './date-formatting'
import { buildWeekRules } from './week-rules'
import { toZonedMs } from './date-value'
import { NativeDateFormatterOptions } from './formatting-native'
import { joinDateTimeFormatParts } from './formatting-utils'
import { createFormatter } from './formatting'
import { organizeRawLocales, buildLocale } from './locale'
import { BASE_OPTION_DEFAULTS } from '../options/options'

// public
import { DateInput } from '../api/public-types'

export interface FormatDateOptions extends NativeDateFormatterOptions {
  locale?: string
}

export interface FormatRangeOptions extends FormatDateOptions {
  isEndExclusive?: boolean
}

export function formatDate(dateInput: DateInput, options: FormatDateOptions = {}): string {
  let dateEnv = buildDateEnv(options)
  let formatter = createFormatter(options)
  let date = dateEnv.createMarkerMeta(dateInput)

  if (!date) { // TODO: warning?
    return ''
  }

  return joinDateTimeFormatParts(dateEnv.formatZonedToParts(toZonedMs(date, dateEnv.zone), formatter))
}

export function formatRange(
  startInput: DateInput,
  endInput: DateInput,
  options: FormatRangeOptions, // mixture of env and formatter settings
): string {
  let dateEnv = buildDateEnv(typeof options === 'object' && options ? options : {}) // pass in if non-null object
  let formatter = createFormatter(options)
  let start = dateEnv.createMarkerMeta(startInput)
  let end = dateEnv.createMarkerMeta(endInput)

  if (!start || !end) { // TODO: warning?
    return ''
  }

  return joinDateTimeFormatParts(
    dateEnv.formatRangeToParts(
      { start: toZonedMs(start, dateEnv.zone), end: toZonedMs(end, dateEnv.zone) },
      formatter,
      options.isEndExclusive,
    ),
  )
}

// TODO: more DRY and optimized
// the settings may also give anything a calendar's date environment takes (week rules, week text)
function buildDateEnv(settings: FormatRangeOptions & Record<string, any>) {
  let locale = buildLocale(settings.locale || 'en', organizeRawLocales([]).map) // TODO: don't hardcode 'en' everywhere
  let formatting = new DateFormatting({
    timeZone: settings.timeZone ?? BASE_OPTION_DEFAULTS.timeZone,
    calendarSystem: settings.calendarSystem ?? 'gregory',
    locale,
    weekTextLong: settings.weekTextLong,
    weekTextShort: settings.weekTextShort,
    cmdFormatter: settings.cmdFormatter,
  })

  return new DateEnv(
    formatting,
    buildWeekRules(locale.week, settings.weekNumberCalculation, settings.firstDay),
  )
}
