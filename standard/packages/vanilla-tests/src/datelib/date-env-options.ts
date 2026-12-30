import { describe, expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'

/*
Which option changes rebuild the calendar's date environment (its date math) and its formatting
(what its formatters have built). The two are built apart, so a week-rule change keeps the
formatting.
*/
describe('date environment', () => {
  async function initDayGridCalendar() {
    const calendar = initCalendar({ initialView: 'dayGridMonth', initialDate: '2024-01-10' })
    await waitForSettle()
    return calendar
  }

  it('keeps the formatting when firstDay changes', async () => {
    const calendar = await initDayGridCalendar()
    const { dateEnv } = calendar.getCurrentData()

    calendar.setOption('firstDay', 1)
    await waitForSettle()

    const newDateEnv = calendar.getCurrentData().dateEnv
    expect(newDateEnv).not.toBe(dateEnv)
    expect(newDateEnv.weekDow).toBe(1)
    expect(newDateEnv.formatting).toBe(dateEnv.formatting)
  })

  it('keeps the formatting when weekNumberCalculation changes', async () => {
    const calendar = await initDayGridCalendar()
    const { dateEnv } = calendar.getCurrentData()

    calendar.setOption('weekNumberCalculation', 'ISO')
    await waitForSettle()

    const newDateEnv = calendar.getCurrentData().dateEnv
    expect(newDateEnv).not.toBe(dateEnv)
    expect(newDateEnv.weekDow).toBe(1) // ISO weeks start on Monday
    expect(newDateEnv.formatting).toBe(dateEnv.formatting)
  })

  it('rebuilds both when the time zone changes', async () => {
    const calendar = await initDayGridCalendar()
    const { dateEnv } = calendar.getCurrentData()

    calendar.setOption('timeZone', 'America/Chicago')
    await waitForSettle()

    const newDateEnv = calendar.getCurrentData().dateEnv
    expect(newDateEnv.formatting).not.toBe(dateEnv.formatting)
    expect(newDateEnv.timeZone).toBe('America/Chicago')
    expect(newDateEnv.formatting.timeZone).toBe('America/Chicago')
  })

  it('keeps both when an unrelated option changes', async () => {
    const calendar = await initDayGridCalendar()
    const { dateEnv } = calendar.getCurrentData()

    calendar.setOption('dayMaxEvents', 2)
    await waitForSettle()

    expect(calendar.getCurrentData().dateEnv).toBe(dateEnv)
  })

  // a locale from a plugin's defaults, not the user's options
  it('keeps both when an unrelated option changes, with a locale from a plugin', async () => {
    const calendar = initCalendar({
      plugins: [{ name: 'fr-default', optionDefaults: { locale: 'fr' } }],
      initialView: 'dayGridMonth',
      initialDate: '2024-01-10',
    })
    await waitForSettle()
    const { dateEnv } = calendar.getCurrentData()
    expect(dateEnv.formatting.locale.codes).toEqual(['fr'])

    calendar.setOption('dayMaxEvents', 2)
    await waitForSettle()
    calendar.setOption('firstDay', 3)
    await waitForSettle()

    expect(calendar.getCurrentData().dateEnv.formatting).toBe(dateEnv.formatting)
  })

  // what formatting functions get: a Date whose UTC fields hold the reading, as before markers were records
  it('gives a formatting function its date as a Date', async () => {
    const calendar = await initDayGridCalendar()
    const str = calendar.formatDate('2024-01-15T10:00:00', (info) => info.date.marker.toISOString())
    expect(str).toBe('2024-01-15T10:00:00.000Z')
  })
})

it('distinguishes omitted, Gregorian and ISO formats without changing the month', async () => {
  const date = new Date('2024-03-11')
  const calendar = initCalendar({ initialView: 'dayGridMonth', initialDate: date, locale: 'fa' })
  const format = { year: 'numeric', month: 'long', day: 'numeric' } as const
  for (const system of [undefined, 'gregory', 'iso8601', undefined] as const) {
    calendar.setOption('calendarSystem', system)
    await waitForSettle()
    const expected = new Intl.DateTimeFormat('fa', { ...format, calendar: system, timeZone: 'UTC' })
    expect(calendar.formatDate(date, format)).toBe(expected.format(date))
    const override = { ...format, calendar: 'hebrew' }
    expect(calendar.formatDate(date, override)).toBe(
      new Intl.DateTimeFormat('fa', { ...override, timeZone: 'UTC' }).format(date),
    )
    expect(calendar.view.currentStart).toEqual(new Date('2024-03-01'))
  }
})
