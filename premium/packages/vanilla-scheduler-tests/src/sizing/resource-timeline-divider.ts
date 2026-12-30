import { config } from 'fullcalendar/protected-api'
import classNames from 'fullcalendar/protected-styles'
import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { getRectCenter, pointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getAriaCell, getResourceColumnHeaders, getText, getTimeScroller } from '../lib/models/timeline-layout'
import { getElCenter, simulateDrag, simulateMouse } from '../lib/dom-snapshot/mouse'

// The time scrolls less far while it's wider. That isn't a scroll by the user, though the mouse is down
it.each([
  ['the scrollTime', false],
  ['where the user just scrolled', true],
])('keeps %s when dragging the divider away and back', async (_desc, isUserScroll) => {
  const calendar = initCalendar({
    initialView: 'resourceTimelineDay',
    initialDate: '2024-01-03',
    scrollTime: isUserScroll ? '00:00' : '23:00',
    slotMinWidth: 40,
    resourceColumnsWidth: 400,
    resources: [{ id: 'a', title: 'a' }],
  })
  await waitForSettle()

  const dividerEl = Array.from(calendar.el.querySelectorAll('.' + classNames.internalPaneResizer))
    .find((el) => el.getBoundingClientRect().height > 100)!
  const scrollerEl = getTimeScroller(calendar.el)

  if (isUserScroll) {
    await pointer.wheel(getRectCenter(scrollerEl.getBoundingClientRect()), 0, 2000)
    await new Promise((resolve) => setTimeout(resolve, 100)) // not until the scroll ends
  }

  const { scrollLeft } = scrollerEl
  expect(scrollLeft).toBeGreaterThan(100)

  const start = getElCenter(dividerEl)
  const dragBy = async (dx: number) => {
    simulateMouse(document, 'mousemove', { clientX: start.clientX + dx, clientY: start.clientY })
    await waitForSettle()
  }
  const waitForScrollEnd = () => new Promise((resolve) => setTimeout(resolve, config.scrollEndWait + 50))

  simulateMouse(dividerEl, 'mousedown', start)
  await dragBy(-20)
  await dragBy(-300)
  expect(scrollerEl.scrollLeft).toBeLessThan(scrollLeft - 50)

  // a pause, with only some of the way back
  await dragBy(-200)
  await waitForScrollEnd()
  expect(scrollerEl.scrollLeft).toBeLessThan(scrollLeft - 50)

  await dragBy(0)
  simulateMouse(dividerEl, 'mouseup', start)
  await waitForSettle()
  expect(Math.abs(scrollerEl.scrollLeft - scrollLeft)).toBeLessThan(2)

  await waitForScrollEnd()
  expect(Math.abs(scrollerEl.scrollLeft - scrollLeft)).toBeLessThan(2)
})

describe('resizing in the resource area', () => {
  const options = {
    initialView: 'resourceTimelineDay',
    initialDate: '2024-01-03',
    resourceColumnsWidth: 400,
    resourceColumns: [
      { field: 'title', width: 200 },
      { field: 'floor' },
    ],
    resources: [{ id: 'a', title: 'a' }],
  }
  const getColWidths = (root: HTMLElement) => (
    getResourceColumnHeaders(root).map((el) => getAriaCell(el).getBoundingClientRect().width)
  )

  // A transform changes the size on screen, where the mouse is, and not the layout's
  it.each([1, 0.5])('follows the mouse at a scale of %s', async (scale) => {
    const calendar = initCalendar(options)
    calendar.el.style.transform = `scale(${scale})`
    await waitForSettle()

    const [firstWidth] = getColWidths(calendar.el)
    await simulateDrag(queryResizer(calendar.el), 40, 0)
    await waitForSettle()
    expect(getColWidths(calendar.el)[0]).toBeCloseTo(firstWidth + 40, 0)

    const dividerEl = queryDivider(calendar.el)
    const { x } = dividerEl.getBoundingClientRect()
    await simulateDrag(dividerEl, 40, 0)
    await waitForSettle()
    expect(queryDivider(calendar.el).getBoundingClientRect().x).toBeCloseTo(x + 40, 0)
  })

  it('forgets a dragged width once there are other columns', async () => {
    const calendar = initCalendar(options)
    await waitForSettle()
    const originalWidths = getColWidths(calendar.el)

    await simulateDrag(queryResizer(calendar.el), 60, 0)
    await waitForSettle()
    const draggedWidths = getColWidths(calendar.el)
    expect(draggedWidths[0]).toBeCloseTo(originalWidths[0] + 60, 0)

    calendar.setOption('resourceColumns', [{ field: 'id', width: 80 }, ...options.resourceColumns])
    await waitForSettle()
    expect(getResourceColumnHeaders(calendar.el).map(getText)).toHaveLength(3)
    expect(getColWidths(calendar.el)[0]).toBeCloseTo(80, 0)
    expect(getColWidths(calendar.el)[1]).toBeCloseTo(originalWidths[0], 0)

    // the same columns, though as new objects
    calendar.setOption('resourceColumns', options.resourceColumns.map((column) => ({ ...column })))
    await waitForSettle()
    expect(getColWidths(calendar.el)).toEqual(draggedWidths)
  })

  it('tells columns without a field apart', async () => {
    const resourceColumns = ['One', 'Two'].map((headerContent) => ({ headerContent, cellContent: () => 'x' }))
    const calendar = initCalendar({ ...options, resourceColumns })
    await waitForSettle()
    const originalWidths = getColWidths(calendar.el)
    await simulateDrag(queryResizer(calendar.el), 60, 0)
    await waitForSettle()
    expect(getColWidths(calendar.el)[0]).toBeCloseTo(originalWidths[0] + 60, 0)

    calendar.setOption('resourceColumns', [...resourceColumns].reverse())
    await waitForSettle()
    expect(getColWidths(calendar.el)).toEqual(originalWidths)
  })

  function queryDivider(root: HTMLElement): HTMLElement {
    return Array.from(root.querySelectorAll<HTMLElement>('.' + classNames.internalPaneResizer))
      .find((el) => el.offsetHeight > 100)!
  }

  function queryResizer(root: HTMLElement): HTMLElement {
    return root.querySelector<HTMLElement>('.' + classNames.cursorColResizer + ':not(.' + classNames.internalPaneResizer + ')')!
  }
})
