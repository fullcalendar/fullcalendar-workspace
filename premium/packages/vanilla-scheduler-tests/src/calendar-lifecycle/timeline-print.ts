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

  /*
  A printed resource row's cells mount in order, the lane last, and unmount in the same order, so the
  lane's callbacks run after the row's other cells'
  */
  it('runs a printed row\'s lane callbacks after its cells\'', async () => {
    const calls: string[] = []
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      initialDate: '2020-08-09',
      resources: [{ id: 'a', title: 'Resource A' }],
      resourceCellDidMount: () => calls.push('cell mount'),
      resourceCellWillUnmount: () => calls.push('cell unmount'),
      resourceLaneDidMount: () => calls.push('lane mount'),
      resourceLaneWillUnmount: () => calls.push('lane unmount'),
    })
    await waitForSettle()

    calendar.trigger('_beforeprint')
    await waitForSettle()
    calls.length = 0 // just the printed row's, from here

    calendar.trigger('_afterprint')
    await waitForSettle()

    // the print row unmounts, then the screen row mounts
    const printUnmounts = calls.slice(0, calls.indexOf('cell mount'))
    expect(printUnmounts).toEqual(['cell unmount', 'lane unmount'])
  })
})
