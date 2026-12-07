import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

/*
The premium views read no view context in their outer component (no contextType): their bodies subscribe
instead, so an option change still reaches them.
For the standard views: vanilla-tests src/view-render/granular-contexts.ts
*/
describe('premium views without a contextType', () => {
  it.each(['resourceDayGridWeek', 'resourceTimeGridWeek', 'timelineWeek', 'resourceTimelineWeek'])('update on an option change in %s', async (initialView) => {
    const calendar = initCalendar({
      initialView,
      initialDate: '2024-01-04',
      resources: [{ id: 'a', title: 'Resource A' }],
      events: [{ title: 'event', start: '2024-01-04T10:00:00', resourceId: 'a' }],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el)).not.toHaveLength(0)
    expect(calendar.el.querySelectorAll('.probe-class')).toHaveLength(0)

    calendar.setOption('eventClass', () => 'probe-class')
    await waitForSettle()

    expect(calendar.el.querySelectorAll('.probe-class').length).toBeGreaterThan(0)
  })
})
