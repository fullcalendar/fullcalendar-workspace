import { describe, expect, it } from 'vitest'
import { DateEnv } from '../../../preact/src/datelib/env'
import { buildWeekRules } from '../../../preact/src/datelib/week-rules'
import { DateFormatting } from '../../../preact/src/datelib/date-formatting'
import type { CalendarSystem } from 'fullcalendar'
import * as systems from '../../../preact/src/calendar-systems'
import { shouldDisplayMonthStart } from '../../../preact/src/daygrid/month-start'
import { createDuration } from '../../../preact/src/datelib/duration'
import { createFormatter } from '../../../preact/src/datelib/formatting'
import { joinDateTimeFormatParts } from '../../../preact/src/datelib/formatting-utils'
import type { PlainMs } from '../../../preact/src/datelib/marker'
import type { Locale } from '../../../preact/src/datelib/locale'

const { hebrew, islamicCivil, islamicUmmAlQura, persian } = systems

const enLocale: Locale = {
  codeArg: 'en',
  codes: ['en'],
  week: { dow: 0, doy: 4 },
  simpleNumberFormat: new Intl.NumberFormat('en'),
  options: {},
}

function createEnv(calendarSystem: CalendarSystem): DateEnv {
  return new DateEnv(
    new DateFormatting({ timeZone: 'UTC', calendarSystem, locale: enLocale }),
    buildWeekRules(enLocale.week),
  )
}

function toIsoDay(env: DateEnv, marker: PlainMs): string {
  return env.formatIso(marker, { omitTime: true })
}

const ONE_MONTH = createDuration({ months: 1 })
const ONE_YEAR = createDuration({ years: 1 })

it('uses the calendar identified by each exported handle', () => {
  for (const system of Object.values(systems)) {
    const env = createEnv(system)
    const date = env.createMarker('2024-03-25')
    const formatter = new Intl.DateTimeFormat('en', { calendar: system.id, timeZone: 'UTC', day: 'numeric' })
    expect(formatter.resolvedOptions().calendar).toBe(system.id)
    expect(env.getDay(date), system.id).toBe(Number(formatter.format(date)))
  }
})

it.each([null, 'hebrew', { id: 'hebrew' }])('rejects an invalid calendar system %j', (input) => {
  expect(() => createEnv(input as unknown as CalendarSystem)).toThrow('Invalid calendarSystem')
})

it('distinguishes the two Islamic systems at the start of 1446', () => {
  const civil = createEnv(islamicCivil)
  const saudi = createEnv(islamicUmmAlQura)
  const date = civil.createMarker('2024-07-10')
  expect(toIsoDay(civil, civil.startOfYear(date))).toBe('2024-07-08')
  expect(toIsoDay(saudi, saudi.startOfYear(date))).toBe('2024-07-07')
})

describe('Hebrew calendar', () => {
  const env = createEnv(hebrew)
  const shevat1 = env.createMarker('2024-01-11') // 1 Shevat 5784, a leap year
  const adarII1 = env.createMarker('2024-03-11') // 1 Adar II 5784
  const nisan1 = env.createMarker('2024-04-09') // 1 Nisan 5784

  it('starts a month on its first day', () => {
    expect(toIsoDay(env, env.startOfMonth(env.createMarker('2024-02-20')))).toBe('2024-02-10') // 1 Adar I
  })

  it('starts a year at Tishrei', () => {
    expect(toIsoDay(env, env.startOfYear(env.createMarker('2024-02-20')))).toBe('2023-09-16') // 1 Tishrei 5784
  })

  it('adds months across a leap month', () => {
    const adarI1 = env.add(shevat1, ONE_MONTH)
    expect(toIsoDay(env, adarI1)).toBe('2024-02-10')
    expect(toIsoDay(env, env.add(adarI1, ONE_MONTH))).toBe('2024-03-11') // Adar II
    expect(toIsoDay(env, env.add(shevat1, createDuration({ months: 3 })))).toBe('2024-04-09') // Nisan
  })

  it('counts whole months across a leap month', () => {
    expect(env.diffWholeMonths(shevat1, nisan1)).toBe(3)
  })

  it.each([
    ['only Adar I', '2024-02-10', '2024-03-11', false],
    ['a day more', '2024-02-10', '2024-03-12', true],
    ['Adar I and II', '2024-02-10', '2024-04-09', true],
    ['only Adar II, in weeks', '2024-03-12', '2024-04-09', false],
  ])('names the months in a view of %s: %s to %s', (_desc, start, end, isShown) => {
    const range = { start: env.createMarker(start), end: env.createMarker(end) }
    expect(shouldDisplayMonthStart(range.start, range, env)).toBe(isShown)
    expect(shouldDisplayMonthStart(adarII1, range, env)).toBe(isShown)
  })

  it('counts whole years by month, not by its place in the year', () => {
    // Adar II of a leap year is the next year's Adar, though one month later in the year
    expect(env.diffWholeYears(adarII1, env.createMarker('2025-03-01'))).toBe(1) // 1 Adar 5785
  })

  it('adds years keeping the month, not its place in the year', () => {
    expect(toIsoDay(env, env.add(adarII1, ONE_YEAR))).toBe('2025-03-01') // 1 Adar 5785
    expect(toIsoDay(env, env.subtract(env.createMarker('2025-03-01'), ONE_YEAR))).toBe('2024-03-11') // 1 Adar II
    expect(toIsoDay(env, env.add(adarII1, createDuration({ years: 1, months: 1 })))).toBe('2025-03-30') // 1 Nisan
  })

  it('keeps the time when adding years and months', () => {
    const marker = env.add(env.createMarker('2024-03-11T09:30:00'), createDuration({ years: 1, months: 1, hours: 1 }))
    expect(env.formatIso(marker, { omitTimeZoneOffset: true })).toBe('2025-03-30T10:30:00')
  })

  // the calendar's own math. Gregorian markers still read years 0 to 99 as 1900s (Date.UTC)
  it('keeps ISO years before 100', () => {
    const marker = env.createMarker([56, 2, 22]) // 0056-03-22
    expect(toIsoDay(env, env.addMonths(marker, 0))).toBe('0056-03-22')
    expect(toIsoDay(env, env.startOfMonth(marker)).startsWith('0056-')).toBe(true)
  })

  it('rolls time past a day over into the next', () => {
    const marker = env.calendarSystem.arrayToMarker([5784, 0, 1, 25])
    expect(env.formatIso(marker, { omitTimeZoneOffset: true })).toBe('2023-09-17T01:00:00')
  })

  it('has 13 months in a leap year', () => {
    const yearStart = env.startOfYear(shevat1)
    const nextYearStart = env.add(yearStart, ONE_YEAR)
    expect(toIsoDay(env, nextYearStart)).toBe('2024-10-03') // 1 Tishrei 5785
    expect(env.diffWholeMonths(yearStart, nextYearStart)).toBe(13)
  })

  it('formats in the Hebrew calendar', () => {
    const parts = env.formatToParts(adarII1, createFormatter({ month: 'long', day: 'numeric' }))
    expect(joinDateTimeFormatParts(parts)).toBe('1 Adar II')
  })
})

describe('Islamic (Umm al-Qura) calendar', () => {
  const env = createEnv(islamicUmmAlQura)

  it('starts a month on its first day', () => {
    expect(toIsoDay(env, env.startOfMonth(env.createMarker('2024-03-20')))).toBe('2024-03-11') // 1 Ramadan 1445
  })

  it('starts a year at Muharram', () => {
    expect(toIsoDay(env, env.startOfYear(env.createMarker('2024-03-20')))).toBe('2023-07-19') // 1 Muharram 1445
  })

  it('adds months of the calendar\'s lengths', () => {
    const ramadan1 = env.createMarker('2024-03-11')
    expect(toIsoDay(env, env.add(ramadan1, ONE_MONTH))).toBe('2024-04-10') // 1 Shawwal
    expect(toIsoDay(env, env.add(ramadan1, createDuration({ months: 3 })))).toBe('2024-06-07') // 1 Dhu al-Hijjah
  })

  it('counts whole months and years', () => {
    const muharram1445 = env.createMarker('2023-07-19')
    const muharram1446 = env.createMarker('2024-07-07')
    expect(env.diffWholeMonths(muharram1445, muharram1446)).toBe(12)
    expect(env.diffWholeYears(muharram1445, muharram1446)).toBe(1)
  })
})

describe('Persian calendar', () => {
  const env = createEnv(persian)

  it('starts a month on its first day', () => {
    expect(toIsoDay(env, env.startOfMonth(env.createMarker('2024-03-25')))).toBe('2024-03-20') // 1 Farvardin 1403
  })

  it('adds months of the calendar\'s lengths', () => {
    const farvardin1 = env.createMarker('2024-03-20')
    expect(toIsoDay(env, env.add(farvardin1, ONE_MONTH))).toBe('2024-04-20') // 1 Ordibehesht
    expect(toIsoDay(env, env.add(farvardin1, ONE_YEAR))).toBe('2025-03-21') // 1 Farvardin 1404
  })
})
