import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import * as vdom from 'fullcalendar/preact'
import {
  useCalendarCore, useDateEnv, useNow, usePluginHooks, useViewContext, useViewOptions, useViewSpec,
} from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

/*
The granular contexts (planning/phase-11-contexts-and-store-reads.md, 11a): each part of the view
context keeps its identity unless what it holds changes, and never changes while the facade
(useViewContext) holds. A custom view reads them all on every render; a consumer under a parent
that never updates proves a context change alone re-renders it
*/
describe('granular contexts', () => {
  const { createElement, Component } = vdom as any
  type Snapshot = { [name: string]: unknown }
  let snapshots: Snapshot[]
  let blockedRenderCnt: number

  function ProbeView() {
    useNow('day') // so a day tick re-renders the view

    snapshots.push({
      facade: useViewContext(),
      core: useCalendarCore(),
      pluginHooks: usePluginHooks(),
      dateEnv: useDateEnv(),
      viewSpec: useViewSpec(),
      options: useViewOptions(),
    })

    return createElement('div', { style: { height: '100px' } },
      createElement(Blocker, null, createElement(OptionsConsumer, null)),
    )
  }

  class Blocker extends Component {
    shouldComponentUpdate() {
      return false
    }

    render() {
      return this.props.children
    }
  }

  function OptionsConsumer() {
    useViewOptions()
    blockedRenderCnt += 1
    return null
  }

  const options: CalendarOptions = {
    plugins: [{
      name: 'probe-view',
      views: {
        probeView: {
          duration: { days: 1 },
          content: () => createElement(ProbeView, null),
        },
        otherProbeView: {
          duration: { days: 2 },
          content: () => createElement(ProbeView, null),
        },
      },
    }],
    initialView: 'probeView',
    initialDate: '2024-01-04',
  }

  beforeEach(() => {
    snapshots = []
    blockedRenderCnt = 0
  })

  // the last snapshot before the action vs the last after, per context: true if the same object
  async function probe(action: (calendar: Calendar) => void) {
    const calendar = initCalendar(options)
    await waitForSettle()
    const before = snapshots[snapshots.length - 1]
    const blockedBefore = blockedRenderCnt

    action(calendar)
    await waitForSettle()

    const after = snapshots[snapshots.length - 1]
    const same: { [name: string]: boolean } = {}

    for (const name in before) {
      same[name] = before[name] === after[name]
    }

    return { same, reachedBody: after !== before, blockedRenders: blockedRenderCnt - blockedBefore }
  }

  it('keeps every context on navigation', async () => {
    const res = await probe((calendar) => calendar.next())

    expect(res.reachedBody, 'the view re-rendered').toBe(true)
    expect(res.same).toEqual({
      facade: true, core: true, pluginHooks: true, dateEnv: true, viewSpec: true, options: true,
    })
    expect(res.blockedRenders).toBe(0)
  })

  it('keeps every context on a now tick', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    vi.setSystemTime(new Date('2024-01-04T23:59:00Z'))

    initCalendar(options) // the test default timeZone is UTC
    await waitForSettle()
    const before = snapshots[snapshots.length - 1]
    const blockedBefore = blockedRenderCnt

    vi.advanceTimersByTime(2 * 60 * 1000) // across midnight
    await waitForSettle()

    const after = snapshots[snapshots.length - 1]
    expect(after, 'the view re-rendered').not.toBe(before)
    for (const name in before) {
      expect(after[name], name).toBe(before[name])
    }
    expect(blockedRenderCnt - blockedBefore).toBe(0)
  })

  it('replaces only the options and view spec on an unrelated option change', async () => {
    const res = await probe((calendar) => calendar.setOption('dragScroll', false))

    expect(res.same).toEqual({
      facade: false, core: true, pluginHooks: true, dateEnv: true, viewSpec: false, options: false,
    })
    expect(res.blockedRenders).toBe(1)
  })

  it('replaces only the options and view spec on a view switch', async () => {
    const res = await probe((calendar) => calendar.changeView('otherProbeView'))

    expect(res.same).toEqual({
      facade: false, core: true, pluginHooks: true, dateEnv: true, viewSpec: false, options: false,
    })
  })

  it('replaces the date env too when an option it depends on changes', async () => {
    const res = await probe((calendar) => calendar.setOption('firstDay', 3))

    expect(res.same).toEqual({
      facade: false, core: true, pluginHooks: true, dateEnv: false, viewSpec: false, options: false,
    })
    expect(res.blockedRenders).toBe(1)
  })
})

// the built-in views read no view context in their outer component: their bodies subscribe instead
describe('built-in views without a contextType', () => {
  it.each(['dayGridMonth', 'timeGridWeek', 'listWeek', 'multiMonthYear'])('update on an option change in %s', async (initialView) => {
    const calendar = initCalendar({
      initialView,
      initialDate: '2024-01-04',
      events: [{ title: 'event', start: '2024-01-04T10:00:00' }],
    })
    await waitForSettle()
    expect(getEventEls(calendar.el)).not.toHaveLength(0)
    expect(calendar.el.querySelectorAll('.probe-class')).toHaveLength(0)

    calendar.setOption('eventClass', () => 'probe-class')
    await waitForSettle()

    expect(calendar.el.querySelectorAll('.probe-class').length).toBeGreaterThan(0)
  })
})
