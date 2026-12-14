import { describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { getEventEls, queryPart, queryParts } from '../lib/models/events'
import { getMoreLinkEls } from '../lib/models/event-content'
import { getRectCenter, pointer } from '../lib/pointer'
import { expectSameIn1970 } from '../lib/same-in-1970'
import { waitForSettle } from '../lib/settle'
import { getActiveRange, getCurrentRange } from '../lib/view-dates'

describe('dates at the start of 1970 (the number 0)', () => {
  function buildEvents(year: string) {
    return [
      { id: 'allday', title: 'All day', start: `${year}-01-01` },
      { id: 'midnight', title: 'At midnight', start: `${year}-01-01T00:00:00`, end: `${year}-01-01T02:00:00` },
      { id: 'across', title: 'Across', start: `${Number(year) - 1}-12-31T22:00:00`, end: `${year}-01-01T00:00:00` },
      { id: 'days', title: 'Days', start: `${Number(year) - 1}-12-30`, end: `${year}-01-03` },
      { id: 'bg', start: `${year}-01-01T00:00:00`, end: `${year}-01-01T03:00:00`, display: 'background' },
      { id: 'inverse', start: `${year}-01-01T00:00:00`, end: `${year}-01-01T12:00:00`, display: 'inverse-background' },
      { id: 'recurring', title: 'Recurring', daysOfWeek: [4], startTime: '00:00', startRecur: `${year}-01-01` },
    ]
  }

  it.each([
    'dayGridMonth', 'dayGridWeek', 'dayGridDay', 'timeGridWeek', 'timeGridDay', 'listWeek', 'listDay', 'multiMonthYear',
  ])('%s renders as at other dates', async (initialView) => {
    const html = await expectSameIn1970((year): CalendarOptions => ({
      initialView,
      initialDate: `${year}-01-01`,
      now: () => `${year}-01-01T00:00:00`, // a function, so the clock stands still
      nowIndicator: true,
      scrollTime: 0,
      events: buildEvents(year),
      eventTimeFormat: { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' },
    }))
    expect(html).toContain('At midnight')
  })

  it('opens the popover of the day\'s "+more" link', async () => {
    const allDays: boolean[] = []
    const html = await expectSameIn1970(
      (year): CalendarOptions => ({
        initialView: 'dayGridMonth',
        initialDate: `${year}-01-01`,
        dayMaxEvents: 1,
        events: buildEvents(year),
        moreLinkClick(info) {
          allDays.push(info.allDay)
          return 'popover'
        },
      }),
      async (calendar, year) => {
        const cellEl = queryParts(calendar.el, 'dayCell').find((el) => el.dataset.date === `${year}-01-01`)!
        await pointer.click(getRectCenter(getMoreLinkEls(cellEl)[0].getBoundingClientRect()))
      },
    )
    expect(allDays).toEqual([true, true])
    expect(html).toContain('popover')
  })

  it('takes 0 as a timestamp', async () => {
    const calendar = initCalendar({ initialView: 'dayGridMonth', initialDate: 0, events: [{ id: '1', start: 0 }] })
    await waitForSettle()
    expect(calendar.view.title).toBe('January 1970')
    expect(calendar.getEventById('1')!.start!.valueOf()).toBe(0)
    expect(getEventEls(calendar.el, '1').length).toBe(1)

    calendar.select({ start: 0, end: 86400000, allDay: true })
    await waitForSettle()
    expect(queryPart(calendar.el, 'highlight')).not.toBe(null)
  })

  it('can be now', async () => {
    const calendar = initCalendar({ initialView: 'dayGridDay', now: 0 })
    expect(getCurrentRange(calendar)).toEqual(['1970-01-01', '1970-01-02'])
  })

  it('navigates to it with changeView', async () => {
    const calendar = initCalendar({ initialView: 'dayGridMonth', initialDate: '1981-05-01' })
    calendar.changeView('dayGridDay', '1970-01-01')
    await waitForSettle()
    expect(getCurrentRange(calendar)).toEqual(['1970-01-01', '1970-01-02'])

    calendar.gotoDate('1981-05-01')
    calendar.changeView('dayGridWeek', 0)
    expect(getCurrentRange(calendar)).toEqual(['1969-12-28', '1970-01-04'])

    calendar.changeView('dayGrid', { start: 0, end: 172800000 })
    expect(getCurrentRange(calendar)).toEqual(['1970-01-01', '1970-01-03'])
  })

  it('isn\'t what an invalid date means', () => {
    const calendar = initCalendar({ initialView: 'dayGridDay', initialDate: 'invalid', now: '1981-05-01' })
    expect(getCurrentRange(calendar)).toEqual(['1981-05-01', '1981-05-02'])

    calendar.gotoDate('invalid')
    calendar.changeView('dayGridWeek', 'invalid')
    expect(getCurrentRange(calendar)).toEqual(['1981-04-26', '1981-05-03'])
    expect(() => calendar.formatIso('invalid')).toThrow()
  })

  it('works as an edge of validRange', async () => {
    const calendar = initCalendar({
      initialView: 'dayGridWeek',
      initialDate: '1970-01-01',
      validRange: { start: '1970-01-01' },
    })
    expect(getActiveRange(calendar)).toEqual(['1970-01-01', '1970-01-04'])

    calendar.setOption('validRange', { end: '1970-01-01' })
    expect(getActiveRange(calendar)).toEqual(['1969-12-28', '1970-01-01'])
  })

  it('is skipped when its weekday is hidden', async () => {
    const calendar = initCalendar({
      initialView: 'threeDay',
      views: { threeDay: { type: 'dayGrid', duration: { days: 3 } } },
      initialDate: '1970-01-01',
      hiddenDays: [4],
    })
    expect(getActiveRange(calendar)).toEqual(['1970-01-02', '1970-01-04'])
  })
})
