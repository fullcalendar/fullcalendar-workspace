import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getEventEls } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'

describe('timeline print', () => {
  it.each([
    ['timelineDay', true],
    ['timelineDay', false],
    ['resourceTimelineDay', true],
    ['resourceTimelineDay', false],
  ])('navigates during print in %s with scrollTimeReset=%s', async (initialView, scrollTimeReset) => {
    const slotMinWidth = 100
    const calendar = initCalendar({
      initialView,
      initialDate: '2024-01-03',
      slotDuration: '01:00',
      slotMinWidth,
      scrollTimeReset,
      scrollTime: '02:00',
      resources: [{ id: 'a', title: 'A' }],
      events: [
        { start: '2024-01-03T02:00', resourceId: 'a' },
        { start: '2024-01-04T06:00', resourceId: 'a' },
      ],
    })
    await waitForSettle()

    calendar.trigger('_beforeprint')
    try {
      await waitForSettle()
      const eventLeft = () => getEventEls(calendar.el)[0].getBoundingClientRect().left
      const firstLeft = eventLeft()
      calendar.batchRendering(() => {
        calendar.setOption('scrollTime', '06:00')
        calendar.next()
      })
      await waitForSettle()

      // Without a reset the clip stays at 02:00 and the event moves four hours right.
      const expectedShift = scrollTimeReset ? 0 : 4 * slotMinWidth
      expect(Math.abs(eventLeft() - firstLeft - expectedShift)).toBeLessThan(2)
    } finally {
      calendar.trigger('_afterprint')
    }
  })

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
  A resource row's cells mount in order, the lane last, and unmount in the same order, so the lane's
  callbacks run after the row's other cells', entering print and leaving it
  */
  it('runs a resource row\'s lane callbacks after its cells\', through print', async () => {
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

    expect(calls).toEqual(['cell mount', 'lane mount'])
    calls.length = 0

    // the screen row unmounts, then the print row mounts
    calendar.trigger('_beforeprint')
    await waitForSettle()
    expect(calls).toEqual(['cell unmount', 'lane unmount', 'cell mount', 'lane mount'])
    calls.length = 0

    // the print row unmounts, then the screen row mounts
    calendar.trigger('_afterprint')
    await waitForSettle()
    expect(calls).toEqual(['cell unmount', 'lane unmount', 'cell mount', 'lane mount'])
  })
})
