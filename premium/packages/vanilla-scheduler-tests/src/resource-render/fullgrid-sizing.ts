import { describe, expect, it } from 'vitest'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getResourceCells, getResourceLane, getTimeScroller } from '../lib/models/timeline-layout'

describe('resource timeline lane measurements', () => {
  it('keeps both panes aligned when the number of slot header tiers changes', async () => {
    const formats = [{ month: 'short' }, { day: 'numeric' }, { hour: 'numeric' }] as const
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      resources: [{ id: 'a', title: 'Room' }],
    })

    for (const count of [1, 2, 3, 2, 1]) {
      calendar.setOption('slotHeaderFormat', formats.slice(-count))
      await waitForSettle()
      const cell = getResourceCells(calendar.el, 'a')[0]
      expect(getResourceLane(calendar.el, 'a').getBoundingClientRect().top).toBe(cell.getBoundingClientRect().top)
    }
  })

  it('releases a tall measured lane when there are no slots', async () => {
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      initialDate: '2025-01-01',
      expandRows: false,
      resources: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
      events: Array.from({ length: 4 }, () => ({ resourceId: 'a', start: '2025-01-01T10:00' })),
    })
    await waitForSettle()
    const height = (id: string) => getResourceLane(calendar.el, id).getBoundingClientRect().height
    expect(height('a')).toBeGreaterThan(height('b') + 30)
    calendar.setOption('slotMaxTime', '00:00')
    await waitForSettle()
    expect(Math.abs(height('a') - height('b'))).toBeLessThanOrEqual(1)
  })

  for (const [label, lane] of [[4, 0], [0, 4]]) {
    it(`sizes each pane with its own separator (label ${label}px, lane ${lane}px)`, async () => {
      const style = document.createElement('style')
      style.textContent = `
        .label-edge { border-bottom-width: ${label}px !important }
        .lane-edge { border-bottom-width: ${lane}px !important }
        .label-size { height: 30px !important; margin: 0 !important; padding: 0 !important }
        .lane-size { height: 30px; margin-block: 5px; padding: 0 !important }
      `
      document.head.appendChild(style)
      try {
        const calendar = initCalendar({
          initialView: 'resourceTimelineDay',
          expandRows: false,
          eventOverlap: false,
          resourceRowClass: 'label-edge',
          resourceCellInnerClass: 'label-size',
          resourceLaneClass: 'lane-edge',
          resourceLaneTopClass: 'lane-size',
          resources: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
        })
        await waitForSettle()
        const first = getResourceLane(calendar.el, 'a')
        const second = getResourceLane(calendar.el, 'b')
        expect(first.getBoundingClientRect().height).toBe(40 + lane)
        expect(second.getBoundingClientRect().top).toBe(first.getBoundingClientRect().bottom)
        style.textContent += '.lane-edge { border-bottom-width: 6px !important }'
        await waitForSettle()
        expect(first.getBoundingClientRect().height).toBe(46)
        calendar.setOption('resourceLaneTopClass', '')
        await waitForSettle()
        expect(first.getBoundingClientRect().height).toBe(30 + label)
        style.textContent += '.label-edge { border-bottom-width: 6px !important }'
        await waitForSettle()
        expect(first.getBoundingClientRect().height).toBe(36)
      } finally {
        style.remove()
      }
    })
  }

  it('mounts only real cells and releases the same elements when virtualized away', async () => {
    const mounted = new Set<HTMLElement>()
    const unmounted = new Set<HTMLElement>()
    const calendar = initCalendar({
      initialView: 'resourceTimelineDay',
      height: 240,
      virtualization: true,
      resources: Array.from({ length: 100 }, (_, i) => ({ id: String(i), title: 'Room ' + i })),
      resourceCellDidMount({ el }) {
        mounted.add(el)
      },
      resourceCellWillUnmount({ el }) {
        unmounted.add(el)
      },
    })
    await waitForSettle()
    const first = getResourceCells(calendar.el, '0')[0]
    expect(mounted.has(first)).toBe(true)
    expect([...mounted].every(el => calendar.el.contains(el) || unmounted.has(el))).toBe(true)
    const scroller = getTimeScroller(calendar.el)
    scroller.scrollTop = scroller.scrollHeight
    await waitForSettle()
    expect(unmounted.has(first)).toBe(true)
    expect([...unmounted].every(el => mounted.has(el))).toBe(true)
    expect(first.isConnected).toBe(false)
  })
})
