import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { getVerticalScroller } from '@fullcalendar-tests/standard/src/lib/models/slots'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

/*
With virtualization, the rendered rows must cover the body after the height option changes from auto
(where the window scrolls the rows) to a number (where the body scroller does)
*/
describe('timeline virtualization across a height change', () => {
  it('renders rows down to the bottom of the body', async () => {
    const resources = Array.from({ length: 100 }, (_, i) => (
      { id: `r${String(i).padStart(3, '0')}`, title: `Resource ${i}` }
    ))
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      initialDate: '2024-01-03',
      virtualization: true,
      height: 'auto',
      resources,
    })
    await waitForSettle()

    calendar.setOption('height', 3000) // taller than the window, which sized the rows before
    await waitForSettle()

    // the resource area's body scroller
    const cellEls = queryParts(calendar.el, 'resourceCell')
    const scrollerRect = getVerticalScroller(cellEls[0]).getBoundingClientRect()
    const lowestBottom = Math.max(...cellEls.map((cellEl) => cellEl.getBoundingClientRect().bottom))

    expect(scrollerRect.bottom).toBeGreaterThan(window.innerHeight) // the scenario: a body taller than the window
    expect(lowestBottom).toBeGreaterThanOrEqual(scrollerRect.bottom - 1)
  })
})
