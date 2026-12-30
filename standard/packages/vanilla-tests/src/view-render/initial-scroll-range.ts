import { describe, expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { queryPart } from '../lib/models/events'
import { DayGridModel } from '../lib/models/day-grid'
import { getVerticalScroller } from '../lib/models/slots'
import { waitForSettle } from '../lib/settle'

/*
A scrollTime near the end can be further than the slots can scroll at first. It's reached once they can
*/
describe('scrollTime past the scroll range', () => {
  const options = {
    initialView: 'timeGridWeek',
    initialDate: '2024-01-03',
    scrollTime: '23:00',
  }

  function expectScrolledToEnd(root: HTMLElement) {
    const scrollerEl = getVerticalScroller(queryPart(root, 'slotLane')!)
    const maxScroll = scrollerEl.scrollHeight - scrollerEl.clientHeight
    expect(maxScroll).toBeGreaterThan(100)
    expect(Math.abs(scrollerEl.scrollTop - maxScroll)).toBeLessThan(1.5)
  }

  it('is reached when all-day events measure and take height from the slots', async () => {
    const calendar = initCalendar({
      ...options,
      height: 500,
      events: Array.from({ length: 6 }, (_, i) => ({ title: `event ${i}`, start: '2024-01-03' })),
    })
    await waitForSettle()
    expectScrolledToEnd(calendar.el)
  })

  it('is reached when height:auto becomes a fixed height', async () => {
    const calendar = initCalendar({ ...options, height: 'auto' })
    await waitForSettle()
    calendar.setOption('height', 500)
    await waitForSettle()
    expectScrolledToEnd(calendar.el)
  })
})

/*
A date without a cell scrolls to the first week after it
*/
describe('initial scroll to a hidden day', () => {
  it.each([
    ['the week after a weekend', '2026-03-14', '2026-03-16'],
    ['the week of the last day before one, at any time', '2026-06-12T14:00:00', '2026-06-08'],
  ])('shows %s', async (_desc, initialDate, firstDate) => {
    const calendar = initCalendar({
      initialView: 'dayGridYear',
      initialDate,
      weekends: false,
      height: 500,
    })
    await waitForSettle()

    const cellEl = new DayGridModel(calendar.el).getDayCell(firstDate)
    const scrollerEl = getVerticalScroller(cellEl)
    const distance = cellEl.getBoundingClientRect().top - scrollerEl.getBoundingClientRect().top
    expect(Math.abs(distance)).toBeLessThan(3)
  })
})
