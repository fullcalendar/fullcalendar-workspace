import { describe, expect, it } from 'vitest'
import { initCalendar } from '../lib/calendar'
import { queryPart } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

describe('timeGrid axis width', () => {
  // the label's height used to count toward the axis width (planning/hook-toolkit-spec.md §9)
  it('is not widened by a tall week-number label', async () => {
    const calendar = initCalendar({
      initialView: 'timeGridWeek',
      initialDate: '2024-01-03',
      weekNumbers: true,
      weekNumberHeaderContent: { html: '<div style="width:4px;height:300px"></div>' },
    })
    await waitForSettle()

    expect(queryPart(calendar.el, 'weekNumberHeader')!.getBoundingClientRect().width).toBeLessThan(150)
  })
})
