import { describe, expect, it, vi } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { getResourceLane, getText } from '../lib/models/timeline-layout'

/*
Group columns (resourceColumns with `group: true`): a group's cell spans the rows of its resources, so
it's exactly as tall as them, also when the rows are stretched: by expandRows, or by an outer group's
cell that's taller than its rows.
SEE ALSO: timeline.ts, for the resource area's columns and rows
*/
describe('resource timeline group columns', () => {
  const options: CalendarOptions = {
    initialView: 'resourceTimelineDay',
    initialDate: '2024-01-10',
    scrollTime: '00:00',
    resourceColumns: [
      { field: 'building', group: true },
      { field: 'floor', group: true },
      { field: 'title' },
    ],
    resources: [
      { id: 'r1', title: 'Room 1', building: 'A', floor: '1' },
      { id: 'r2', title: 'Room 2', building: 'A', floor: '1' },
      { id: 'r3', title: 'Room 3', building: 'A', floor: '2' },
      { id: 'r4', title: 'Room 4', building: 'B', floor: '1' },
    ],
  }

  // each group cell, with the resources whose rows it spans. two cells read "1": floor 1 of A and of B
  const GROUP_CELLS: [text: string, firstResourceId: string, lastResourceId: string][] = [
    ['A', 'r1', 'r3'],
    ['1', 'r1', 'r2'],
    ['2', 'r3', 'r3'],
    ['B', 'r4', 'r4'],
    ['1', 'r4', 'r4'],
  ]

  // rows stretched by expandRows, and rows stretched by building A's cell, which holds a floor column
  const STRETCHED: [name: string, options: CalendarOptions][] = [
    ['expandRows', { height: 600, expandRows: true }],
    ['a tall outer group cell', {
      resourceColumns: [
        {
          field: 'building',
          group: true,
          cellContent: (info) => ({ html: `<div style="height:300px">${info.fieldValue}</div>` }),
        },
        { field: 'floor', group: true },
        { field: 'title' },
      ],
    }],
  ]

  // a group cell's row wrapper, which is positioned and sized, top to bottom within each text
  function getGroupCellRowEls(root: HTMLElement, text: string): HTMLElement[] {
    return queryParts(root, 'resourceCell')
      .filter((el) => el.hasAttribute('aria-rowspan') && getText(el) === text)
      .map((el) => el.parentElement!)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  }

  function expectGroupCellsSpanTheirRows(root: HTMLElement): void {
    const seenCnts: Record<string, number> = {}

    for (const [text, firstResourceId, lastResourceId] of GROUP_CELLS) {
      const index = seenCnts[text] || 0
      seenCnts[text] = index + 1

      const cellRect = getGroupCellRowEls(root, text)[index].getBoundingClientRect()
      const top = getResourceLane(root, firstResourceId).getBoundingClientRect().top
      const bottom = getResourceLane(root, lastResourceId).getBoundingClientRect().bottom

      expect(Math.abs(cellRect.top - top), `top of ${text} (${firstResourceId})`).toBeLessThan(1)
      expect(Math.abs(cellRect.bottom - bottom), `bottom of ${text} (${lastResourceId})`).toBeLessThan(1)
    }
  }

  async function getClickedResourceIds(calendar: ReturnType<typeof initCalendar>, dateClick: ReturnType<typeof vi.fn>) {
    const timeline = new TimelineModel(calendar.el)
    const clickedIds: (string | undefined)[] = []

    for (const resource of options.resources as { id: string }[]) {
      dateClick.mockClear()
      await timeline.clickDateTime({ date: '2024-01-10T02:30', resourceId: resource.id })
      clickedIds.push(dateClick.mock.calls[0]?.[0].resource?.id)
    }

    return clickedIds
  }

  it('sizes each group cell to the rows it spans', async () => {
    const calendar = initCalendar(options)
    await waitForSettle()

    expectGroupCellsSpanTheirRows(calendar.el)
  })

  it('reports the clicked resource', async () => {
    const dateClick = vi.fn()
    const calendar = initCalendar({ ...options, dateClick })
    await waitForSettle()

    expect(await getClickedResourceIds(calendar, dateClick)).toEqual(['r1', 'r2', 'r3', 'r4'])
  })

  /*
  KNOWN BUG (`it.fails` until fixed), in 7.1.5 too: stretching the rows leaves the group cells at their
  unstretched height, and the row lookup that clicks, selections and drops use skips a group whose
  cell ends above the pointer. See planning/resource-rows-plan.md, B1 and B2
  */
  describe.each(STRETCHED)('with rows stretched by %s', (_name, stretchOptions) => {
    it.fails('sizes each group cell to the rows it spans', async () => {
      const calendar = initCalendar({ ...options, ...stretchOptions })
      await waitForSettle()

      expectGroupCellsSpanTheirRows(calendar.el)
    })

    it.fails('reports the clicked resource', async () => {
      const dateClick = vi.fn()
      const calendar = initCalendar({ ...options, ...stretchOptions, dateClick })
      await waitForSettle()

      expect(await getClickedResourceIds(calendar, dateClick)).toEqual(['r1', 'r2', 'r3', 'r4'])
    })
  })
})
