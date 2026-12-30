import { describe, expect, it } from 'vitest'
import { createElement } from 'fullcalendar/preact'
import { VerticalGrid } from 'fullcalendar/fullgrid/vertical'
import { Grid } from 'fullcalendar/fullgrid/two-axis'
import { afterSize, createViewComponent, watchWidth } from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'

describe('FullGrid sections', () => {
  for (const [name, GridComponent] of [['vertical', VerticalGrid], ['two-axis', Grid]] as const) {
    it(`delivers the ${name} viewport and calendar resize in one batch`, async () => {
      const batches: number[][] = []
      let outer = 0
      let inner = 0
      const commit = () => {
        batches.push([outer, inner])
      }

      function Probe() {
        const props = {
          bounded: true,
          canvasWidth: 1200,
          header: createElement('div', null, 'Header'),
          clientWidthRef(width: number | null) {
            if (width != null) {
              inner = width
              afterSize(commit)
            }
          },
        }
        return createElement(GridComponent, props, createElement('div', null, 'Row'))
      }

      const calendar = initCalendar({
        views: { probe: createViewComponent(Probe) as any },
        initialView: 'probe',
      })
      const disconnect = watchWidth(calendar.el, (width) => {
        outer = width
        afterSize(commit)
      })
      try {
        await waitForSettle()
        const initial = inner
        expect(initial).toBeGreaterThan(0)
        batches.length = 0
        calendar.el.style.width = '700px'
        await waitForSettle()
        expect(batches).toEqual([[700, initial - 200]])
      } finally {
        disconnect()
      }
    })
  }
})
