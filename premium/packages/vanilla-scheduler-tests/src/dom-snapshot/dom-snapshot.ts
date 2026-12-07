import { beforeAll, describe, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { whenSettled } from 'fullcalendar/protected-api'
import { DOM_FIXTURES, DomFixture } from '../lib/dom-snapshot/fixtures'
import { COUNT_SCENARIOS, CountScenario, CallCounts, buildCountingOptions } from '../lib/dom-snapshot/counts'
import { serializeEls } from '../lib/dom-snapshot/serialize'
import { DOM_SNAPSHOT_CSS, DOM_SNAPSHOT_PLUGINS } from '../lib/dom-snapshot/plugins'

/*
Records DOM snapshots and render-hook call counts for scripts/bin/dom-snapshot.js, which sets
VITE_DOM_SNAPSHOT. Without it, normal test runs only see one skipped placeholder. Results go back to
the script as task meta, which Vitest sends to its reporters in Node.

Depends only on the built packages, so it also runs copied into another checkout (with src/lib/dom-snapshot/).
*/

declare module 'vitest' {
  interface TaskMeta {
    domSnapshotMeta?: { runtime: 'preact' | 'react' }
    domSnapshot?: { name: string, html: string, resizeObserverLoops: number }
    domSnapshotCounts?: { name: string, counts: CallCounts, variedOptions: string[] }
  }
}

const isEnabled = Boolean((import.meta as any).env.VITE_DOM_SNAPSHOT)

// each count scenario runs this many times. the max is recorded, and any variation is reported
const COUNT_RUNS = 3

const TIMEOUT = 30000

if (isEnabled) {
  describe('dom-snapshot', () => {
    beforeAll(() => {
      const styleEl = document.createElement('style')
      styleEl.textContent = DOM_SNAPSHOT_CSS
      document.head.appendChild(styleEl)

      return () => {
        styleEl.remove()
      }
    })

    it('reports the runtime', ({ task }) => {
      const el = createContainerEl()
      const calendar = createCalendar({ initialView: 'dayGridDay' }, el)
      const runtime = Object.keys(calendar.el.querySelector('*')).some((key) => key.startsWith('__react'))
        ? 'react'
        : 'preact'

      calendar.destroy()
      el.remove()

      task.meta.domSnapshotMeta = { runtime }
    })

    for (const fixture of DOM_FIXTURES) {
      it(fixture.name, async ({ task }) => {
        const { result: html, resizeObserverLoops } = await swallowResizeObserverLoops(
          () => recordFixture(fixture),
        )
        task.meta.domSnapshot = { name: fixture.name, html, resizeObserverLoops }
      }, TIMEOUT)
    }

    for (const scenario of COUNT_SCENARIOS) {
      it(`counts ${scenario.name}`, async ({ task }) => {
        const maxCounts: CallCounts = {}
        const minCounts: CallCounts = {}

        for (let run = 0; run < COUNT_RUNS; run += 1) {
          const { result: counts } = await swallowResizeObserverLoops(() => countScenario(scenario))

          for (const name of new Set([...Object.keys(counts), ...Object.keys(maxCounts)])) {
            maxCounts[name] = Math.max(maxCounts[name] ?? 0, counts[name] ?? 0)
            minCounts[name] = Math.min(minCounts[name] ?? Infinity, counts[name] ?? 0)
          }
        }

        const variedOptions = Object.keys(maxCounts).filter((name) => minCounts[name] !== maxCounts[name])

        task.meta.domSnapshotCounts = { name: scenario.name, counts: maxCounts, variedOptions }
      }, TIMEOUT)
    }
  })
} else {
  it.skip('dom-snapshot (records only through scripts/bin/dom-snapshot.js)', () => {})
}

/*
Constructed directly rather than through initCalendar, which adds the test-part-* marker classes and
the Vitest suites' option defaults. See plugins.ts
*/
function createCalendar(options: CalendarOptions, el: HTMLElement): Calendar {
  const calendar = new Calendar(el, { plugins: DOM_SNAPSHOT_PLUGINS, ...options })
  calendar.render()
  return calendar
}

async function recordFixture(fixture: DomFixture): Promise<string> {
  const prevBodyChildren = new Set(Array.from(document.body.children))
  const el = createContainerEl()
  const calendar = createCalendar(fixture.options, el)

  try {
    await waitForLayout()

    if (fixture.setup) {
      await fixture.setup(calendar)
      await waitForLayout()
    }

    // the calendar, then anything rendered outside it, like portals or a drag mirror
    const els = [
      el,
      ...Array.from(document.body.children).filter((child) => child !== el && !prevBodyChildren.has(child)),
    ]

    return serializeEls(els)
  } finally {
    if (fixture.teardown) {
      await fixture.teardown(calendar)
    }

    calendar.destroy()
    el.remove()
  }
}

async function countScenario(scenario: CountScenario): Promise<CallCounts> {
  const counts: CallCounts = {}
  const el = createContainerEl()
  const calendar = createCalendar({ ...scenario.options, ...buildCountingOptions(counts) }, el)

  try {
    await waitForLayout()

    if (scenario.action) {
      for (const name of Object.keys(counts)) {
        delete counts[name]
      }

      await scenario.action(calendar, el)
      await waitForLayout()
    }

    return { ...counts }
  } finally {
    calendar.destroy()
    el.remove()
  }
}

function createContainerEl(): HTMLElement {
  const el = document.createElement('div')

  el.style.width = '1100px'
  document.body.appendChild(el)

  return el
}

// as under Karma (a 100ms timeout, then two frames), then whatever rendering is still in flight
async function waitForLayout() {
  await new Promise((resolve) => setTimeout(resolve, 100))
  await new Promise(requestAnimationFrame)
  await new Promise(requestAnimationFrame)
  await whenSettled()
}

/*
ResizeObserver loop errors are benign. They're counted, because they can point to measurement problems
*/
async function swallowResizeObserverLoops<Result>(
  f: () => Promise<Result>,
): Promise<{ result: Result, resizeObserverLoops: number }> {
  const origOnError = window.onerror
  let resizeObserverLoops = 0

  window.onerror = (message, ...args) => {
    if (typeof message === 'string' && message.includes('ResizeObserver loop')) {
      resizeObserverLoops += 1
      return true
    }
    return origOnError?.(message, ...args)
  }

  try {
    return { result: await f(), resizeObserverLoops }
  } finally {
    window.onerror = origOnError
  }
}
