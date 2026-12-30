import { describe, expect, expectTypeOf, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getAriaCell, getResourceCells, getResourceColumnHeaders, getText } from '../lib/models/timeline-layout'

/*
What the resource area's header and cell hooks are told about their column: level, field and index.
SEE ALSO: slots.ts, for a resourceColumnHeaderContent slot
*/
describe('resource area column info', () => {
  const options: CalendarOptions = {
    initialView: 'resourceTimelineDay',
    resources: [
      { id: 'a', title: 'Auditorium A', occupancy: 40, building: '460 Bryant' },
    ],
  }

  /*
  The super-header (aria-colspan, above the columns), and the column headers left to right
  */
  function getHeaderTexts(root: HTMLElement): { superHeader: string[], columns: string[] } {
    const headerEls = getResourceColumnHeaders(root)
    return {
      superHeader: headerEls.filter((el) => getAriaCell(el).hasAttribute('aria-colspan')).map(getText),
      columns: headerEls.filter((el) => !getAriaCell(el).hasAttribute('aria-colspan')).map(getText),
    }
  }

  it('keeps the computed index out of resourceColumns input', () => {
    type Column = NonNullable<CalendarOptions['resourceColumns']>[number]
    expectTypeOf<Column>().not.toHaveProperty('index')
  })

  it('tells column headers from the super-header by level, and columns apart by field', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumns: [
        { field: 'title' },
        { field: 'occupancy' },
      ],
      resourceColumnHeaderContent: (info) => (
        info.level === 0 ? `${info.field} ${info.index}` : `level ${info.level}`
      ),
    })
    await waitForSettle()

    expect(getHeaderTexts(calendar.el)).toEqual({
      superHeader: ['level 1'],
      columns: ['title 0', 'occupancy 1'],
    })
  })

  it('gives the super-header no field or index', async () => {
    const infos: any[] = []
    initCalendar({
      ...options,
      resourceColumns: [{ field: 'title' }],
      resourceColumnHeaderContent: (info) => {
        infos.push(info)
        return 'header'
      },
    })
    await waitForSettle()

    const superHeaderInfo = infos.find((info) => info.level === 1)
    expect(superHeaderInfo).toBeTruthy()
    expect('field' in superHeaderInfo).toBe(false)
    expect('index' in superHeaderInfo).toBe(false)
  })

  it('tells columns without a field apart by index, with the field the cells get', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumns: [
        { headerContent: (info) => `${info.field} ${info.index}` },
        { headerContent: (info) => `${info.field} ${info.index}` },
      ],
      resourceCellContent: (info) => `${info.field} ${info.index}`,
    })
    await waitForSettle()

    expect(getHeaderTexts(calendar.el).columns).toEqual(['title 0', 'title 1'])
    expect(getResourceCells(calendar.el, 'a').map(getText)).toEqual(['title 0', 'title 1'])
  })

  it('gives the one default column field \'title\' and index 0, with no super-header', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumnHeaderContent: (info) => `${info.level} ${info.field} ${info.index}`,
      resourceCellContent: (info) => `${info.field} ${info.index}`,
    })
    await waitForSettle()

    expect(getHeaderTexts(calendar.el)).toEqual({ superHeader: [], columns: ['0 title 0'] })
    expect(getResourceCells(calendar.el, 'a').map(getText)).toEqual(['title 0'])
  })

  it('gives a column\'s own headerContent the same info', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumns: [
        { field: 'occupancy', headerContent: (info) => `${info.field} ${info.index} ${info.level}` },
      ],
    })
    await waitForSettle()

    expect(getResourceColumnHeaders(calendar.el).map(getText)).toEqual(['occupancy 0 0'])
  })

  it('gives cells their column\'s index', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumns: [
        { field: 'title' },
        { field: 'occupancy' },
      ],
      resourceCellContent: (info) => `${info.field} ${info.index}`,
    })
    await waitForSettle()

    expect(getResourceCells(calendar.el, 'a').map(getText)).toEqual(['title 0', 'occupancy 1'])
  })

  it('keeps the original indexes when group columns move to the front on screen and in print', async () => {
    const calendar = initCalendar({
      ...options,
      resourceColumns: [
        { field: 'title', headerContent: (info) => `${info.field} ${info.index}` },
        { field: 'building', group: true, headerContent: (info) => `${info.field} ${info.index}` },
        { field: 'occupancy', group: true, headerContent: (info) => `${info.field} ${info.index}` },
      ],
      resourceCellContent: (info) => `${info.field} ${info.index}`,
    })
    await waitForSettle()

    function checkColumns() {
      expect(getResourceColumnHeaders(calendar.el).map(getText)).toEqual(['building 1', 'occupancy 2', 'title 0'])
      const groupCellEls = queryParts(calendar.el, 'resourceCell').filter((el) => !el.hasAttribute('data-resource-id'))
      expect(groupCellEls.map(getText)).toEqual(['building 1', 'occupancy 2'])
      expect(getResourceCells(calendar.el, 'a').map(getText)).toEqual(['title 0'])
    }

    checkColumns()
    calendar.trigger('_beforeprint')
    try {
      await waitForSettle()
      expect(calendar.el.querySelector('table')).not.toBeNull()
      checkColumns()
    } finally {
      calendar.trigger('_afterprint')
    }
  })
})
