import { describe, expect, it, vi } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { config } from 'fullcalendar/protected-api'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { TimelineModel } from '../lib/models/timeline'
import { getResourceAreaRows, getResourceLane, getText, getTimeScroller } from '../lib/models/timeline-layout'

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

  function getGroupCells(root: HTMLElement): HTMLElement[] {
    return queryParts(root, 'resourceCell')
      .filter((el) => el.hasAttribute('aria-rowspan'))
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  }

  // a group cell's row wrapper, which is positioned and sized, top to bottom within each text
  function getGroupCellRowEls(root: HTMLElement, text?: string): HTMLElement[] {
    return getGroupCells(root)
      .filter((el) => text === undefined || getText(el) === text)
      .map((el) => el.parentElement!)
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

  // for any rows: each rendered group cell starts at its first rendered resource's row or above, and
  // ends at its last one's bottom or below
  function expectGroupCellsBesideTheirRows(root: HTMLElement): void {
    const cells = getGroupCells(root)

    expect(cells.length).toBeGreaterThan(0)

    for (const cellEl of cells) {
      const building = getText(cellEl)
      const laneRects = getResourceAreaRows(root)
        .filter((row) => row.resourceId && Math.floor(Number(row.resourceId.slice(1)) / 4) === Number(building.slice(1)))
        .map((row) => getResourceLane(root, row.resourceId!).getBoundingClientRect())
      const cellRect = cellEl.parentElement!.getBoundingClientRect()

      for (const laneRect of laneRects) {
        expect(cellRect.top, `top of ${building}`).toBeLessThan(laneRect.top + 1)
        expect(cellRect.bottom, `bottom of ${building}`).toBeGreaterThan(laneRect.bottom - 1)
      }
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

  it('draws a border under each group cell but the last of its column', async () => {
    const calendar = initCalendar(options)
    await waitForSettle()

    // in GROUP_CELLS' order: A, its floors 1 and 2, then B and its floor 1, the last of their columns
    expect(GROUP_CELLS.map(([text], i) => {
      const rowEls = getGroupCellRowEls(calendar.el, text)
      return parseFloat(getComputedStyle(rowEls[i === 4 ? 1 : 0]).borderBottomWidth) > 0
    })).toEqual([true, true, true, false, false])
  })

  /*
  Until 7.1.5, stretching the rows left the group cells at their unstretched height, and the row
  lookup that clicks, selections and drops use skipped a group whose cell ended above the pointer.
  See planning/resource-rows-plan.md, B1 and B2
  */
  describe.each(STRETCHED)('with rows stretched by %s', (_name, stretchOptions) => {
    it('sizes each group cell to the rows it spans', async () => {
      const calendar = initCalendar({ ...options, ...stretchOptions })
      await waitForSettle()

      expectGroupCellsSpanTheirRows(calendar.el)
    })

    it('reports the clicked resource', async () => {
      const dateClick = vi.fn()
      const calendar = initCalendar({ ...options, ...stretchOptions, dateClick })
      await waitForSettle()

      expect(await getClickedResourceIds(calendar, dateClick)).toEqual(['r1', 'r2', 'r3', 'r4'])
    })

    it('selects in the resource the pointer is in', async () => {
      const select = vi.fn()
      const calendar = initCalendar({ ...options, ...stretchOptions, selectable: true, select })
      await waitForSettle()

      await new TimelineModel(calendar.el).selectRange(
        { date: '2024-01-10T02:00', resourceId: 'r3' },
        { date: '2024-01-10T04:00', resourceId: 'r3' },
      )

      expect(select.mock.calls.map(([info]) => info.resource?.id)).toEqual(['r3'])
    })

    it('drops an event on the resource it\'s dragged to', async () => {
      const calendar = initCalendar({
        ...options,
        ...stretchOptions,
        editable: true,
        events: [{ id: 'e', resourceId: 'r1', start: '2024-01-10T02:00', end: '2024-01-10T04:00' }],
      })
      await waitForSettle()

      await new TimelineModel(calendar.el).dragEvent(
        'e',
        { date: '2024-01-10T02:30', resourceId: 'r1' },
        { date: '2024-01-10T02:30', resourceId: 'r3' },
      )

      expect(calendar.getEventById('e')!.getResources().map((resource) => resource.id)).toEqual(['r3'])
    })
  })

  // 15 buildings of 4 rooms, a few of them rendered
  describe('with more rows than are rendered', () => {
    const ROOMS_PER_BUILDING = 4
    const manyRowOptions: CalendarOptions = {
      ...options,
      height: 300,
      virtualization: true,
      resourceColumns: [{ field: 'building', group: true }, { field: 'title' }],
      resources: Array.from({ length: 60 }, (_, i) => ({
        id: 'r' + String(i).padStart(2, '0'),
        title: 'Room ' + i,
        building: 'B' + String(Math.floor(i / ROOMS_PER_BUILDING)).padStart(2, '0'),
      })),
    }

    // Scrolls the body to just inside the room at `index`: the rooms are alike, so by the first two.
    // Waits past the scroll-end debounce, which waitForSettle doesn't wait on
    async function scrollToRoom(root: HTMLElement, index: number): Promise<void> {
      const rowStep = getResourceLane(root, 'r01').getBoundingClientRect().top -
        getResourceLane(root, 'r00').getBoundingClientRect().top

      getTimeScroller(root).scrollTop = rowStep * index + 5
      await waitForSettle()
      await new Promise((resolve) => setTimeout(resolve, config.scrollEndWait))
      await waitForSettle()
    }

    // until 7.1.5, the last rendered cell was treated as the column's last: no border, 1px short
    it('draws a border under every rendered group cell, with the next one right below', async () => {
      const calendar = initCalendar(manyRowOptions)
      await waitForSettle()

      const rowEls = getGroupCellRowEls(calendar.el)
      const rects = rowEls.map((el) => el.getBoundingClientRect())

      expect(rowEls.length).toBeGreaterThan(1)
      expect(rowEls.length).toBeLessThan(15) // not all of them, so none is the column's last
      expect(rowEls.map((el) => parseFloat(getComputedStyle(el).borderBottomWidth) > 0))
        .toEqual(rowEls.map(() => true))

      for (let i = 1; i < rects.length; i += 1) {
        expect(Math.abs(rects[i].top - rects[i - 1].bottom), `cell ${i} under cell ${i - 1}`).toBeLessThan(0.5)
      }
    })

    it('sizes a group cell to its rows, when its first rows aren\'t rendered', async () => {
      const calendar = initCalendar(manyRowOptions)
      await waitForSettle()

      await scrollToRoom(calendar.el, 7) // the last room of the second building

      const renderedIds = getResourceAreaRows(calendar.el).map((row) => row.resourceId)
      expect(renderedIds).not.toContain('r04') // the building's first room
      expect(renderedIds).toContain('r07')

      const cellRect = getGroupCellRowEls(calendar.el, 'B01')[0].getBoundingClientRect()
      const lastLaneRect = getResourceLane(calendar.el, 'r07').getBoundingClientRect()
      const nextCellRect = getGroupCellRowEls(calendar.el, 'B02')[0].getBoundingClientRect()

      expect(cellRect.top).toBeLessThan(lastLaneRect.top - 50) // starts rooms above
      expect(Math.abs(cellRect.bottom - lastLaneRect.bottom)).toBeLessThan(1)
      expect(Math.abs(nextCellRect.top - getResourceLane(calendar.el, 'r08').getBoundingClientRect().top)).toBeLessThan(1)
    })

    // a group cell's row is its first room's, which has an aria row though its own cells aren't rendered
    it('gives every rendered cell one aria row that owns it', async () => {
      const calendar = initCalendar(manyRowOptions)
      await waitForSettle()

      await scrollToRoom(calendar.el, 7) // the last room of the second building

      const rowEls = Array.from(calendar.el.querySelectorAll('[role=row][aria-owns]'))
      const ownedIds = rowEls.flatMap((rowEl) => rowEl.getAttribute('aria-owns')!.split(' '))

      expect(new Set(ownedIds).size).toBe(ownedIds.length)
      expect(ownedIds.filter((id) => !document.getElementById(id))).toEqual([])

      for (const cellEl of queryParts(calendar.el, 'resourceCell')) {
        expect(ownedIds, getText(cellEl)).toContain(cellEl.id)
      }

      // building B01's cell: its row is r04's, the 5th resource, after the header row
      const groupCellEl = getGroupCells(calendar.el).find((el) => getText(el) === 'B01')!
      const ownerEl = rowEls.find((rowEl) => rowEl.getAttribute('aria-owns')!.split(' ').includes(groupCellEl.id))!

      expect(ownerEl.getAttribute('aria-rowindex')).toBe('6')
      expect(ownerEl.getAttribute('aria-owns')).toBe(groupCellEl.id)
      expect(groupCellEl.getAttribute('aria-rowspan')).toBe(String(ROOMS_PER_BUILDING))
    })

    // the scroll's anchor is a row, found from the scroll position, beside the group cells
    it('keeps the visible row in place when the row-height estimate changes at scroll end', async () => {
      const calendar = initCalendar({
        ...manyRowOptions,
        resources: Array.from({ length: 1000 }, (_, i) => ({
          id: 'r' + String(i).padStart(4, '0'),
          building: 'B' + String(Math.floor(i / ROOMS_PER_BUILDING)).padStart(3, '0'),
        })),
        // enough tall rows to set the first estimate, then short rows, measured during the scroll
        resourceCellContent: (info) => ({
          html: `<div style="height:${info.resource && info.resource.id < 'r0010' ? 80 : 10}px"></div>`,
        }),
      })
      await waitForSettle()
      const scrollerEl = getTimeScroller(calendar.el)

      const getFirstVisibleRow = () => {
        const scrollerTop = scrollerEl.getBoundingClientRect().top
        return getResourceAreaRows(calendar.el)
          .filter((row) => row.resourceId)
          .map((row) => ({ id: row.resourceId, top: row.el.getBoundingClientRect().top - scrollerTop }))
          .find((row) => row.top >= 0)!
      }

      scrollerEl.scrollTop = 20000
      await waitForSettle() // the rows there are measured, but the scroll hasn't ended
      const rowDuringScroll = getFirstVisibleRow()
      const scrollHeightDuringScroll = scrollerEl.scrollHeight

      await new Promise((resolve) => setTimeout(resolve, config.scrollEndWait))
      await waitForSettle()
      expect(scrollerEl.scrollHeight).toBeLessThan(scrollHeightDuringScroll / 2) // the estimate came down
      const rowAfterScroll = getFirstVisibleRow()
      expect(rowAfterScroll.id).toBe(rowDuringScroll.id)
      expect(Math.abs(rowAfterScroll.top - rowDuringScroll.top)).toBeLessThanOrEqual(1)
      expectGroupCellsBesideTheirRows(calendar.el)
    })
  })

  // a group column's cells have their own virtualizer, which starts where the rows' is
  describe.each([
    ['with a height', { height: 400 }],
    ['with height:auto', { height: 'auto' }],
    ['without virtualization', { height: 400, virtualization: false }],
  ] as [string, CalendarOptions][])('when group cells appear later, %s', (_name, sizeOptions) => {
    it('renders them for resources added later', async () => {
      const calendar = initCalendar({ ...options, ...sizeOptions, resources: [] })
      await waitForSettle()

      for (const resource of options.resources as object[]) {
        calendar.addResource(resource)
      }
      await waitForSettle()

      expect(getGroupCells(calendar.el).map(getText)).toEqual(['A', '1', '2', 'B', '1'])
      expectGroupCellsSpanTheirRows(calendar.el)
    })

    it('renders them for group columns added later', async () => {
      const calendar = initCalendar({ ...options, ...sizeOptions, resourceColumns: [{ field: 'title' }] })
      await waitForSettle()

      calendar.setOption('resourceColumns', options.resourceColumns)
      await waitForSettle()

      expect(getGroupCells(calendar.el).map(getText)).toEqual(['A', '1', '2', 'B', '1'])
      expectGroupCellsSpanTheirRows(calendar.el)
    })
  })
})
