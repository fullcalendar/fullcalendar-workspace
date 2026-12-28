import { describe, expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { queryPart } from '../lib/models/events'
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
