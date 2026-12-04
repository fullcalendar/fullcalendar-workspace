import { describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryPart } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { buildSlotOptions, querySlotEls } from '@fullcalendar-tests/standard/src/lib/slots'
import { getResourceCells, getResourceColumnHeaders, getText } from '../lib/models/timeline-layout'

/*
Vue slots and Angular templates, faked by buildSlotOptions, in the resource timeline's resource area.
SEE ALSO: standard's options/slots.ts
*/
describe('resource area slots', () => {
  const options: CalendarOptions = {
    initialView: 'resourceTimelineDay',
    resources: [
      { id: 'a', title: 'Auditorium A', occupancy: 40, children: [{ id: 'a1', title: 'Seat A1' }] },
    ],
  }

  it('replaces each column\'s own headerContent with a resourceColumnHeaderContent slot', async () => {
    let headerContentCallCnt = 0
    const calendar = initCalendar({
      ...options,
      ...buildSlotOptions({
        resourceColumnHeaderContent: () => 'slot',
      }),
      resourceColumns: [
        { field: 'title', headerContent: () => { headerContentCallCnt++; return 'Room' } },
        { field: 'occupancy', headerContent: () => { headerContentCallCnt++; return 'Occupancy' } },
      ],
    })
    await waitForSettle()

    expect(getResourceColumnHeaders(calendar.el).map(getText)).toEqual(['slot', 'slot'])
    expect(headerContentCallCnt).toBe(0)
  })

  it('gives a resourceColumnHeaderContent slot each column\'s level, field and index, with no super-header', async () => {
    const calendar = initCalendar({
      ...options,
      ...buildSlotOptions({
        resourceColumnHeaderContent: (info) => `${info.level} ${info.field} ${info.index}`,
      }),
      resourceColumns: [
        { field: 'title' },
        { field: 'occupancy' },
      ],
    })
    await waitForSettle()

    expect(getResourceColumnHeaders(calendar.el).map(getText)).toEqual(['0 title 0', '0 occupancy 1'])
  })

  it('replaces the theme\'s resourceExpanderContent with a slot', async () => {
    const calendar = initCalendar({
      ...options,
      ...buildSlotOptions({
        resourceExpanderContent: (info) => (info.isExpanded ? 'collapse' : 'expand'),
      }),
    })
    await waitForSettle()

    const expanderEl = queryPart(getResourceCells(calendar.el, 'a')[0], 'resourceExpander')!
    expect(querySlotEls(expanderEl).length).toBe(1)
    expect(getText(expanderEl)).toBe('collapse') // not also the theme's chevron
    expect(expanderEl.querySelector('svg')).toBe(null)
  })
})
