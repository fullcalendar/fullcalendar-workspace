import { describe, it, expect } from 'vitest'
import { FuncDateFormatter } from '../../../preact/src/datelib/formatting-func'
import { CmdDateFormatter } from '../../../preact/src/datelib/formatting-cmd'
import type { DateFormattingContext, ZonedInstant } from '../../../preact/src/datelib/formatting-interface'
import { DateFormatting, type DateFormattingSettings } from '../../../preact/src/datelib/date-formatting'
import type { Locale } from '../../../preact/src/datelib/locale'
import type { PlainMs } from '../../../preact/src/datelib/marker'
import type { ZonedMs } from '../../../preact/src/datelib/time-zone'

function makeLocale(code: string): Locale {
  return {
    codeArg: code,
    codes: [code],
    week: { dow: 0, doy: 0 },
    simpleNumberFormat: new Intl.NumberFormat(code),
    options: {},
  }
}

function makeContext(settings: Partial<DateFormattingSettings> = {}): DateFormattingContext {
  return {
    formatting: new DateFormatting({
      timeZone: 'UTC',
      calendarSystem: 'gregory',
      locale: makeLocale('en-US'),
      weekTextLong: 'Week',
      weekTextShort: 'W',
      ...settings,
    }),
    computeWeekNumber: () => 1,
  }
}

function makeMarker(isoString: string, timeZoneOffset = 0): ZonedInstant {
  const marker = new Date(isoString).valueOf() as PlainMs
  return { marker, instantMs: new Date(isoString).valueOf() - timeZoneOffset * 60000 as ZonedMs }
}

describe('formatting adapters', () => {
  it('FuncDateFormatter wraps single-date output in a literal part', () => {
    const formatter = new FuncDateFormatter(() => 'alpha')
    expect(formatter.formatToParts(makeMarker('2024-01-15T00:00:00Z'), makeContext())).toEqual([
      { type: 'literal', value: 'alpha' },
    ])
  })

  it('FuncDateFormatter wraps range output in a shared literal part', () => {
    const formatter = new FuncDateFormatter(() => 'alpha -> beta')
    expect(
      formatter.formatRangeToParts(
        makeMarker('2024-01-15T00:00:00Z'),
        makeMarker('2024-01-16T00:00:00Z'),
        makeContext(),
      ),
    ).toEqual([
      { source: 'shared', type: 'literal', value: 'alpha -> beta' },
    ])
  })

  it('CmdDateFormatter returns callback-provided parts as-is for single-date formatting', () => {
    const formatter = new CmdDateFormatter('parts')
    const parts = formatter.formatToParts(
      makeMarker('2024-01-15T00:00:00Z'),
      makeContext({
        cmdFormatter() {
          return [{ type: 'week', value: '7' }]
        },
      }),
    )

    expect(parts).toEqual([{ type: 'week', value: '7' }])
  })

  it('CmdDateFormatter converts callback-provided range parts to shared source parts', () => {
    const formatter = new CmdDateFormatter('parts')
    const parts = formatter.formatRangeToParts(
      makeMarker('2024-01-15T00:00:00Z'),
      makeMarker('2024-01-16T00:00:00Z'),
      makeContext({
        cmdFormatter() {
          return [{ type: 'week', value: '7' }]
        },
      }),
    )

    expect(parts).toEqual([{ source: 'shared', type: 'week', value: '7' }])
  })

  it('CmdDateFormatter wraps string range output in a shared literal part', () => {
    const formatter = new CmdDateFormatter('string')
    const parts = formatter.formatRangeToParts(
      makeMarker('2024-01-15T00:00:00Z'),
      makeMarker('2024-01-16T00:00:00Z'),
      makeContext({
        cmdFormatter() {
          return '15 / 16'
        },
      }),
    )

    expect(parts).toEqual([{ source: 'shared', type: 'literal', value: '15 / 16' }])
  })
})
