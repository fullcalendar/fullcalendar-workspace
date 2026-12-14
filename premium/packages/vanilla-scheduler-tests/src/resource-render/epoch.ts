import { expect, describe, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { expectSameIn1970 } from '@fullcalendar-tests/standard/src/lib/same-in-1970'

// see expectSameIn1970
describe('resource views at the start of 1970 (the number 0)', () => {
  it.each([
    ['resourceTimeGridDay', false],
    ['resourceTimeGridWeek', true],
    ['resourceDayGridWeek', true],
    ['resourceDayGridWeek', false],
    ['resourceTimelineDay', false],
    ['resourceTimelineWeek', false],
    ['resourceTimelineMonth', false],
  ])('%s renders as at other dates (datesAboveResources: %s)', async (initialView, datesAboveResources) => {
    const html = await expectSameIn1970((year): CalendarOptions => ({
      initialView,
      datesAboveResources,
      initialDate: `${year}-01-01`,
      now: () => `${year}-01-01T00:00:00`, // a function, so the clock stands still
      nowIndicator: true,
      scrollTime: 0,
      resources: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
      events: [
        { resourceId: 'a', title: 'All day', start: `${year}-01-01` },
        { resourceId: 'a', title: 'At midnight', start: `${year}-01-01T00:00:00`, end: `${year}-01-01T02:00:00` },
        { resourceId: 'b', title: 'Across', start: `${Number(year) - 1}-12-31T22:00:00`, end: `${year}-01-01T00:00:00` },
        { resourceId: 'b', start: `${year}-01-01T00:00:00`, end: `${year}-01-01T03:00:00`, display: 'background' },
      ],
    }))
    expect(html).toContain('At midnight')
  })
})
