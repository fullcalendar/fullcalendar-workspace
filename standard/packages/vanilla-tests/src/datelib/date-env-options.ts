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

    expect(calendar.getCurrentData().dateEnv.formatting).toBe(dateEnv.formatting)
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
})
