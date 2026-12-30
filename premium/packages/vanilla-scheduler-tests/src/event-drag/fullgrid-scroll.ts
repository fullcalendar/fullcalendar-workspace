import { expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { getHorizontalScroller, getTimeScroller } from '../lib/models/timeline-layout'

it('ignores the passive header during a drag, then scrolls both panes from the body', async () => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2027-03-30',
    editable: true,
    scrollTime: '00:00',
    slotMinWidth: 120,
    resources: [{ id: 'a', title: 'West' }],
    events: [{ id: '1', resourceId: 'a', start: '2027-03-30T01:00', end: '2027-03-30T02:00' }],
  })
  await waitForSettle()
  const header = getHorizontalScroller(queryPart(calendar.el, 'slotHeader')!)
  const body = getTimeScroller(calendar.el)
  const { point } = new TimelineModel(calendar.el).pointForEventAt('1', { date: '2027-03-30T01:15', resourceId: 'a' })
  const x = body.getBoundingClientRect().right - 10
  const top = header.getBoundingClientRect().top
  await pointer.press(point, async () => {
    await pointer.move({ x, y: top + 5 })
    for (let frame = 0; frame < 12; frame += 1) {
      await new Promise(requestAnimationFrame)
    }
    expect(header.scrollLeft).toBe(0)
    expect(body.scrollLeft).toBe(0)
    await pointer.move({ x: x + 5, y: point.y })
    await expect.poll(() => body.scrollLeft).toBeGreaterThan(40)
    expect(header.scrollLeft).toBeGreaterThan(0)
  })
  await waitForSettle()
})
