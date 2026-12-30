import { describe, expect, it } from 'vitest'
import { createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { wheelScroll } from '@fullcalendar-tests/standard/src/lib/user-scroll'
import { queryPart, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getVerticalScroller } from '@fullcalendar-tests/standard/src/lib/models/slots'
import { getTimeScroller } from '../lib/models/timeline-layout'

/*
After printing, the timelines' layouts are new instances, which start from the scroll target their view
held through print (initialScroll), not from scrollTime
*/
describe('timeline scroll position across print', () => {
  it('keeps where the user scrolled a timeline', async () => {
    await testScrollAcrossPrint({ initialView: 'timelineDay' })
  })

  it('keeps where the user scrolled a resource timeline', async () => {
    await testScrollAcrossPrint({
      initialView: 'resourceTimelineDay',
      resources: [{ id: 'a', title: 'Resource A' }],
    })
  })

  // every row is on paper, so nothing scrolls there
  it.each([false, true])('keeps the resources in view (virtualization: %s)', async (virtualization) => {
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      initialDate: '2024-01-03',
      height: 400,
      virtualization,
      resources: Array.from({ length: 60 }, (_, i) => ({ id: `r${i}`, title: `Resource ${i}` })),
    })
    await waitForSettle()
    await wheelScroll(getVerticalScroller(queryPart(calendar.el, 'resourceLane')!), 700)
    const getLaneTop = () => {
      const el = queryParts(calendar.el, 'resourceLane').find((el) => el.getAttribute('data-resource-id') === 'r26')!
      return el.getBoundingClientRect().top - calendar.el.getBoundingClientRect().top
    }
    const top = getLaneTop()
    expect(top).toBeGreaterThan(0)
    expect(top).toBeLessThan(400)

    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()
    expect(Math.abs(getLaneTop() - top)).toBeLessThan(1)
  })

  async function testScrollAcrossPrint(calendarOptions: object) {
    const el = createCalendarElement()
    el.style.width = '600px'
    const calendar = initCalendar({
      initialDate: '2024-01-03',
      scrollTime: '00:00',
      ...calendarOptions,
    }, el)
    await waitForSettle()
    const scrollerEl = getTimeScroller(calendar.el)
    expect(scrollerEl.scrollLeft).toBe(0) // the initial scroll

    await wheelScroll(scrollerEl, 0, 80)
    const scrolledLeft = scrollerEl.scrollLeft
    expect(scrolledLeft).toBeGreaterThan(0)

    calendar.trigger('_beforeprint')
    await waitForSettle()
    calendar.trigger('_afterprint')
    await waitForSettle()

    const newScrollerEl = getTimeScroller(calendar.el)
    expect(newScrollerEl).not.toBe(scrollerEl) // a new layout
    expect(newScrollerEl.scrollLeft).toBe(scrolledLeft)
  }
})
