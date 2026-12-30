import { describe, expect, it } from 'vitest'
import { formatDate, formatRange } from '../../../preact/src/datelib/format-api'
import { enUsSep } from '../lib/intl'

/*
The standalone formatDate/formatRange utilities, which work without a calendar.
*/
describe('formatDate', () => {
  it('formats a date without an offset', () => {
    const str = formatDate('2018-09-04', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
    expect(str).toBe('September 4, 2018')
  })

  it('formats a date-time with an offset in a named time zone', () => {
    const str = formatDate('2018-09-04T00:00:00-05:00', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZoneName: 'short',
      timeZone: 'America/New_York',
      omitCommas: true, // for cross-browser
    })
    expect(str.replace(' at ', ' ')).toBe('September 4 2018 01:00AM GMT-4')
  })
})

describe('formatRange', () => {
  it('formats dates without an offset', () => {
    const str = formatRange('2018-09-04', '2018-10-04', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
    expect(str).toBe(`September 4${enUsSep}October 4, 2018`)
  })

  it('formats date-times with an offset in a named time zone', () => {
    const str = formatRange('2018-09-04T00:00:00-05:00', '2018-10-04T00:00:00-05:00', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZoneName: 'short',
      timeZone: 'America/New_York',
      omitCommas: true, // for cross-browser
    })
    expect(str.replaceAll(' at ', ' '))
      .toBe(`September 4 2018 1:00AM GMT-4${enUsSep}October 4 2018 1:00AM GMT-4`)
  })
})

describe('formatDate with a calendar', () => {
  it('formats in a calendar the options name', () => {
    const str = formatDate('2024-03-11', { calendar: 'hebrew', month: 'long', day: 'numeric' })
    expect(str).toBe('1 Adar II')
  })
})

it.each(['fa', 'th'])('keeps the default Intl calendar for standalone %s formatting', (locale) => {
  const options = { locale, timeZone: 'UTC', year: 'numeric' } as const
  const formatter = new Intl.DateTimeFormat(locale, options)
  const start = new Date('2024-03-11')
  const end = new Date('2025-03-25')
  expect(formatDate(start, options)).toBe(formatter.format(start))
  expect(formatRange(start, end, options)).toBe(formatter.formatRange(start, end))
})
