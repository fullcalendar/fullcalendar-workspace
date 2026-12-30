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

  // merged group cells next to several rows, and the rows under a collapsed row, which print has too
  it('gives every resource timeline cell a row in the accessibility tree', async () => {
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      initialDate: '2020-08-09',
      resourcesInitiallyExpanded: false,
      resourceColumns: [
        { field: 'building', headerContent: 'Building', group: true },
        { field: 'title', headerContent: 'Room' },
      ],
      resources: [
        { id: 'a', building: 'North', title: 'A' },
        { id: 'a1', building: 'North', title: 'A1', parentId: 'a' },
        { id: 'b', building: 'North', title: 'B' },
        { id: 'c', building: 'South', title: 'C' },
      ],
    })
    const getExpanded = () => calendar.el.querySelector('[role="row"][aria-expanded]')?.getAttribute('aria-expanded')
    await waitForSettle()
    expect(getExpanded()).toBe('false')

    calendar.trigger('_beforeprint')
    try {
      await waitForSettle()

      const tableEl = calendar.el.querySelector('[role="table"]')! // nothing expands on paper
      const rowEls = Array.from(tableEl.querySelectorAll('[role="row"]'))
      const ownedEls = rowEls.flatMap((rowEl) => (
        rowEl.hasAttribute('aria-owns')
          ? rowEl.getAttribute('aria-owns')!.split(' ').map((id) => document.getElementById(id))
          : Array.from(rowEl.querySelectorAll('[role="rowheader"], [role="cell"]'))
      ))
      const cellEls = Array.from(tableEl.querySelectorAll(
        '[role="columnheader"], [role="rowheader"], [role="cell"]',
      ))

      expect(rowEls).toHaveLength(1 + 4)
      expect(cellEls).toHaveLength(3 + 2 + 4 * 2)
      expect(new Set(ownedEls)).toEqual(new Set(cellEls))
      expect(ownedEls).toHaveLength(cellEls.length)
    } finally {
      calendar.trigger('_afterprint')
    }
    await waitForSettle()
    expect(getExpanded()).toBe('false')
  })
})
