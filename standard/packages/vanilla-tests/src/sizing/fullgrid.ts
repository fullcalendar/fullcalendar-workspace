import { expect, it, vi } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { queryParts } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

it('does not ask for a header filler for a thin border without a gutter', async () => {
  const style = document.createElement('style')
  style.textContent = '.thin-edge { border-right: 1px solid !important }'
  document.head.appendChild(style)
  try {
    const fillerClass = vi.fn(() => 'test-filler')
    const calendar = initCalendar({ initialView: 'dayGridMonth', height: 'auto', tableBodyClass: 'thin-edge', fillerClass })
    await waitForSettle()
    expect(calendar.el.querySelector('.test-filler')).toBeNull()
    expect(fillerClass).not.toHaveBeenCalled()
  } finally {
    style.remove()
  }
})

it('keeps disabled and enabled lane edges aligned on screen and in stacked print', async () => {
  const style = document.createElement('style')
  style.textContent = '.outer-lane { padding: 10px; margin-left: 4px }'
  document.head.appendChild(style)
  try {
    const calendar = initCalendar({
      initialView: 'timeGridWeek', initialDate: '2025-01-01', validRange: { start: '2025-01-01' },
      dayLaneClass: 'outer-lane', eventPrintLayout: 'stack',
    })
    for (const print of [false, true]) {
      if (print) {
        calendar.trigger('_beforeprint')
      }
      await waitForSettle()
      const lanes = queryParts(calendar.el, 'dayLane')
      // Disabled headers skip the class hook. Read all siblings of a real header.
      const headers = queryParts(calendar.el, 'dayHeader')[0].parentElement!.children
      expect(lanes).toHaveLength(7)
      expect(lanes.some(el => el.hasAttribute('aria-disabled'))).toBe(true)
      lanes.forEach((lane, index) => {
        if (print) {
          expect(lane.tagName).toBe('TD')
          expect(lane.offsetHeight).toBe(lane.closest('tr')!.offsetHeight)
        }
        expect(getComputedStyle(lane).paddingLeft).toBe('0px')
        expect(getComputedStyle(lane).marginLeft).toBe('0px')
        expect(Math.abs(lane.getBoundingClientRect().left - headers[index].getBoundingClientRect().left)).toBeLessThan(2)
      })
    }
  } finally {
    style.remove()
  }
})
