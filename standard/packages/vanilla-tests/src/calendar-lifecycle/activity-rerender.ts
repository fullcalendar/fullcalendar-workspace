import { afterEach, describe, expect, it } from 'vitest'
import * as vdom from 'fullcalendar/preact'
import dayGridPlugin from 'fullcalendar/daygrid'
import timeGridPlugin from 'fullcalendar/timegrid'
import multiMonthPlugin from 'fullcalendar/multimonth'
import listPlugin from 'fullcalendar/list'
import classicThemePlugin from 'fullcalendar/themes/classic'
import testPlugin from '../lib/test-plugin'
import { appendTestElement } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'
import { isForceReact } from '../lib/env'

/*
Neither a plain re-render with the same props nor hiding and showing a calendar in a React <Activity> may
re-render its layouts: measurements reported as null while hidden would otherwise be cleared and
measured again, calling class hooks like tableClass again.
<Activity> is React only, so these run only against the React-rendering builds (FORCE_REACT=1).
*/
describe.skipIf(!isForceReact)('render hooks across a hidden <Activity>', () => {
  const react = vdom as any
  let root: any

  afterEach(() => {
    root?.unmount()
    root = undefined
  })

  // list views have no table, so tableClass is never called there. without events, a list shows noEvents
  it.each([
    ['dayGridMonth', 'tableClass'],
    ['timeGridWeek', 'tableClass'],
    ['multiMonthYear', 'tableClass'],
    ['listWeek', 'noEventsClass'],
  ])('in %s, calls %s no more', async (initialView, hookName) => {
    const containerEl = appendTestElement(document.createElement('div'))
    containerEl.style.width = '600px'
    root = react.createRoot(containerEl)
    let callCnt = 0
    // the same props object every render, so the calendar doesn't re-render for new options
    const fullCalendarProps = {
      plugins: [dayGridPlugin, timeGridPlugin, multiMonthPlugin, listPlugin, classicThemePlugin, testPlugin],
      timeZone: 'UTC',
      initialView,
      initialDate: '2024-01-03',
      height: 400,
      [hookName]: () => {
        callCnt++
        return ''
      },
    }

    function renderInActivity(mode: 'visible' | 'hidden') {
      react.flushSync(() => {
        root.render(
          react.createElement(react.Activity, { mode },
            react.createElement(react.FullCalendar, fullCalendarProps),
          ),
        )
      })
    }

    renderInActivity('visible')
    await waitForSettle()
    expect(callCnt).toBeGreaterThan(0) // the hook is in use

    // a plain re-render with the same props
    let settledCallCnt = callCnt
    renderInActivity('visible')
    await waitForSettle()
    expect(callCnt - settledCallCnt).toBe(0)

    settledCallCnt = callCnt
    renderInActivity('hidden')
    await waitForSettle()
    renderInActivity('visible')
    await waitForSettle()
    expect(callCnt - settledCallCnt).toBe(0)
  })

  /*
  Shown again, a measured element reports its kept size to the ref it reported to before it was hidden,
  whose RefMap key the hide had deleted. That once gave the key a new ref every render, and each move to
  the new ref deleted it again, re-rendering every frame without end, so the calendar never settled
  */
  it.each(['dayGridMonth', 'timeGridWeek', 'multiMonthYear'])('in %s with events, settles once shown again', async (initialView) => {
    const containerEl = appendTestElement(document.createElement('div'))
    containerEl.style.width = '600px'
    root = react.createRoot(containerEl)
    let eventClassCnt = 0
    const fullCalendarProps = {
      plugins: [dayGridPlugin, timeGridPlugin, multiMonthPlugin, classicThemePlugin, testPlugin],
      timeZone: 'UTC',
      initialView,
      initialDate: '2024-01-03',
      height: 400,
      events: [{ start: '2024-01-03', title: 'all-day' }, { start: '2024-01-03T10:00:00', title: 'timed' }],
      eventClass: () => {
        eventClassCnt++
        return ''
      },
    }

    function renderInActivity(mode: 'visible' | 'hidden') {
      react.flushSync(() => {
        root.render(
          react.createElement(react.Activity, { mode },
            react.createElement(react.FullCalendar, fullCalendarProps),
          ),
        )
      })
    }

    renderInActivity('visible')
    await waitForSettle()
    expect(eventClassCnt).toBeGreaterThan(0)

    renderInActivity('hidden')
    await waitForSettle()
    renderInActivity('visible')
    await waitForSettle() // timed out before the fix
    expect(containerEl.textContent).toContain('all-day')
  })
})
