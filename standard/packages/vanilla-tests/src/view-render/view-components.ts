import { describe, expect, it } from 'vitest'
import { createElement } from 'fullcalendar/preact'
import { Scroller, createViewComponent } from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'

/*
View components from createViewComponent (what the built-in views are), given to `views` directly, and the
Scroller's ref as early as its class had it
*/
describe('view components', () => {
  it('renders a view component given as a view directly', async () => {
    const rootRefSawScroller: boolean[] = []

    // an enclosing element's ref callback sees the Scroller's handle already (it attaches when the
    // Scroller's own element does)
    function ProbeBody() {
      const scrollerRef: { current: any } = { current: null }

      return createElement('div', {
        className: 'probe-body',
        style: { height: '100px' },
        ref: (el: HTMLElement | null) => {
          if (el) {
            rootRefSawScroller.push(Boolean(scrollerRef.current && scrollerRef.current.listener))
          }
        },
      }, createElement(Scroller as any, { vertical: true, ref: scrollerRef }, createElement('div', null, 'content')))
    }

    const calendar = initCalendar({
      views: { probe: createViewComponent(ProbeBody) as any }, // typed as options only, but a component works
      initialView: 'probe',
    })
    await waitForSettle()

    expect(calendar.el.querySelectorAll('.probe-body')).toHaveLength(1)
    expect(rootRefSawScroller).toEqual([true])
  })

  // a callback ref's returned cleanup runs instead of the ref being called with null (React 19's
  // contract, honored in both runtimes)
  it('runs a Scroller callback ref\'s cleanup on unmount', async () => {
    const calls: string[] = []

    function CleanupBody() {
      return createElement('div', { style: { height: '100px' } },
        createElement(Scroller as any, {
          vertical: true,
          ref: (handle: unknown) => {
            calls.push(handle ? 'attach' : 'null')
            return () => {
              calls.push('cleanup')
            }
          },
        }),
      )
    }

    const calendar = initCalendar({
      views: { probe: createViewComponent(CleanupBody) as any },
      initialView: 'probe',
    })
    await waitForSettle()
    calendar.destroy()
    await waitForSettle()

    expect(calls[0]).toBe('attach')
    expect(calls).not.toContain('null')
    expect(calls[calls.length - 1]).toBe('cleanup')
  })
})
