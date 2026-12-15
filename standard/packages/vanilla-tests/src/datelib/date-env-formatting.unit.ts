import { describe, it, expect } from 'vitest'
import { DateEnv } from '../../../preact/src/datelib/env'
import { buildWeekRules } from '../../../preact/src/datelib/week-rules'
import { DateFormatting } from '../../../preact/src/datelib/date-formatting'
import { FuncDateFormatter } from '../../../preact/src/datelib/formatting-func'
import { CmdDateFormatter } from '../../../preact/src/datelib/formatting-cmd'
import type { CmdDateFormatterFunc } from '../../../preact/src/datelib/formatting-interface'
import type { Locale } from '../../../preact/src/datelib/locale'
import { formatTimeZoneOffset, joinDateTimeFormatParts } from '../../../preact/src/datelib/formatting-utils'
import type { PlainMs } from '../../../preact/src/datelib/marker'

function makeLocale(code: string): Locale {
  return {
    codeArg: code,
    codes: [code],
    week: { dow: 0, doy: 0 },
    simpleNumberFormat: new Intl.NumberFormat(code),
    options: {},
  }
}

// a marker for a wall-clock reading
function markerFromIso(isoString: string) {
  return new Date(isoString + 'Z').valueOf() as PlainMs
}

describe('DateEnv formatting', () => {
  function makeEnv(cmdFormatter?: CmdDateFormatterFunc, timeZone = 'UTC') {
    const locale = makeLocale('en-US')
    return new DateEnv(
      new DateFormatting({
        timeZone,
        calendarSystem: 'gregory',
        locale,
        weekTextLong: 'Week',
        weekTextShort: 'W',
        cmdFormatter,
      }),
      buildWeekRules(locale.week),
    )
  }

  it('formatToParts returns formatter parts directly', () => {
    const env = makeEnv()
    const formatter = new FuncDateFormatter(({ start }) => `day-${start.day}`)
    const marker = markerFromIso('2024-01-15T00:00:00')

    expect(env.formatToParts(marker, formatter)).toEqual([
      { type: 'literal', value: 'day-15' },
    ])
  })

  it('formatRangeToParts returns shared range parts directly', () => {
    const env = makeEnv(() => [{ type: 'literal', value: 'joined-range' }])
    const formatter = new CmdDateFormatter('range')

    expect(
      env.formatRangeToParts(
        {
          start: env.zone.toZoned(markerFromIso('2024-01-15T00:00:00')),
          end: env.zone.toZoned(markerFromIso('2024-01-16T00:00:00')),
        },
        formatter,
      ),
    ).toEqual([{ source: 'shared', type: 'literal', value: 'joined-range' }])
  })

  it('formatRangeToParts still delegates to cmd-based range formatting', () => {
    const env = makeEnv((_cmd, data) => `${data.start.day}/${data.end!.day}`)
    const formatter = new CmdDateFormatter('range')
    const parts = env.formatRangeToParts(
      {
        start: env.zone.toZoned(markerFromIso('2024-01-15T00:00:00')),
        end: env.zone.toZoned(markerFromIso('2024-01-16T00:00:00')),
      },
      formatter,
    )

    expect(parts).toEqual([{ source: 'shared', type: 'literal', value: '15/16' }])
    expect(joinDateTimeFormatParts(parts)).toBe('15/16')
  })

  // https://github.com/fullcalendar/fullcalendar/issues/5878
  it('formatIso with omitTime gives only the day, whatever the time', () => {
    const env = makeEnv()
    expect(env.formatIso(markerFromIso('2024-01-15T00:00:00'), { omitTime: true })).toBe('2024-01-15')
    expect(env.formatIso(markerFromIso('2024-01-15T23:30:00'), { omitTime: true })).toBe('2024-01-15')
  })

  it('formatIso preserves the UTC suffix when timeZone is UTC', () => {
    const env = makeEnv()
    expect(env.formatIso(markerFromIso('2024-01-15T00:00:00'))).toBe('2024-01-15T00:00:00Z')
  })

  it('formatIso preserves the local offset when timeZone is local', () => {
    const env = makeEnv(undefined, 'local')
    const marker = markerFromIso('2018-06-08T00:00:00')
    const expectedOffset = formatTimeZoneOffset(-new Date(2018, 5, 8).getTimezoneOffset(), true)
    expect(env.formatIso(marker)).toBe('2018-06-08T00:00:00' + expectedOffset)
  })
})
