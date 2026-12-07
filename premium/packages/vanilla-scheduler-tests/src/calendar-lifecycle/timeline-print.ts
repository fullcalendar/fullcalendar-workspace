import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

describe('timeline print', () => {
  // the view's first render happens in print mode, before any screen layout has mounted
  it.each(['resourceTimelineDay', 'timelineDay'])('renders %s when first shown while printing', async (viewType) => {
    const calendar = initCalendar({
      initialView: 'dayGridMonth',
      initialDate: '2020-08-09',
      resources: [{ id: 'a', title: 'Resource A' }],
      events: [{ title: 'Event A', start: '2020-08-09T06:00:00', resourceId: 'a' }],
    })
    await waitForSettle()

    calendar.trigger('_beforeprint')
    try {
      calendar.changeView(viewType)
      await waitForSettle()

      expect(getEventEls(calendar.el)).toHaveLength(1)
      expect(calendar.el.textContent).toContain('Event A')
    } finally {
      calendar.trigger('_afterprint')
    }
  })
})
