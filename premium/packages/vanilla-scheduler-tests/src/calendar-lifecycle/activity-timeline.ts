import { afterEach, describe, expect, it } from 'vitest'
import * as vdom from 'fullcalendar/preact'
import classicThemePlugin from 'fullcalendar/themes/classic'
import timelinePlugin from 'fullcalendar-scheduler/timeline'
import resourceTimelinePlugin from 'fullcalendar-scheduler/resource-timeline'
import testPlugin from '@fullcalendar-tests/standard/src/lib/test-plugin'
import { createPartsPlugin, SCHEDULER_PART_NAMES } from '@fullcalendar-tests/standard/src/lib/parts'
import { appendTestElement } from '@fullcalendar-tests/standard/src/lib/calendar'
import { queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { wheelScroll } from '@fullcalendar-tests/standard/src/lib/user-scroll'
import { isForceReact } from '@fullcalendar-tests/standard/src/lib/env'
import { getResourceLane, getTimeScroller } from '../lib/models/timeline-layout'

/*
The timelines inside a React <Activity>, which mounts the same component instance again when shown.
<Activity> is React only, so these run only against the React-rendering builds (FORCE_REACT=1).
*/

const react = vdom as any

const basePlugins = [
  timelinePlugin,
  resourceTimelinePlugin,
  classicThemePlugin,
  testPlugin,
  createPartsPlugin('test-scheduler-parts', SCHEDULER_PART_NAMES),
]

const baseProps = {
  timeZone: 'UTC',
  schedulerLicenseKey: 'AGPL-My-Frontend-And-Backend-Are-Open-Source',
  initialDate: '2024-01-03',
}

/*
Renders <FullCalendar> with the props into an <Activity>. The props object should be the same every
render, so the calendar doesn't re-render for new options.
*/
function createActivityRenderer(containerEl: HTMLElement, props: object, isStrict = false) {
  const root = react.createRoot(containerEl)

  return {
    root,
    render(mode: 'visible' | 'hidden') {
      const calendarEl = react.createElement(react.FullCalendar, props)

      react.flushSync(() => {
        root.render(
          react.createElement(react.Activity, { mode },
            isStrict ? react.createElement(react.StrictMode, null, calendarEl) : calendarEl,
          ),
        )
      })
    },
  }
}

function createContainer(): HTMLElement {
  const containerEl = appendTestElement(document.createElement('div'))
  containerEl.style.width = '600px'
  return containerEl
}

/*
#8112 bug 2, for the timelines: a view shown again in <Activity> must keep where the user scrolled.
The timelines already kept it (their view holds the scroll, for print), so these guard it.
*/
describe.skipIf(!isForceReact)('timeline scroll position across a hidden <Activity>', () => {
  const manyResources = Array.from({ length: 20 }, (_, i) => ({ id: String(i), title: `Resource ${i}` }))
  let root: any

  afterEach(() => {
    root?.unmount()
    root = undefined
  })

  it('keeps where the user scrolled a timeline', async () => {
    await testScrollAcrossActivity({ initialView: 'timelineDay' })
  })

  it('keeps where the user scrolled a resource timeline', async () => {
    await testScrollAcrossActivity({
      initialView: 'resourceTimelineDay',
      resources: [{ id: 'a', title: 'Resource A' }],
    })
  })

  // a Strict Mode replay is a remount of the same instance too
  it('keeps where the user scrolled a timeline, in Strict Mode', async () => {
    await testScrollAcrossActivity({ initialView: 'timelineDay' }, { isStrict: true })
  })

  it('keeps the resource the user scrolled to', async () => {
    await testScrollAcrossActivity({
      initialView: 'resourceTimelineDay',
      height: 200,
      resources: manyResources,
    }, { scrollsDown: true })
  })

  it('resets to scrollTime for a date change while hidden', async () => {
    await testScrollAcrossActivity({
      initialView: 'timelineDay',
    }, { navigateWhileHidden: true, expectsScrollReset: true })
  })

  it('keeps where the user scrolled for a date change while hidden, without scrollTimeReset', async () => {
    await testScrollAcrossActivity({
      initialView: 'timelineDay',
      scrollTimeReset: false,
    }, { navigateWhileHidden: true })
  })

  it('keeps the height of a timeline that is as tall as its events', async () => {
    const containerEl = createContainer()
    const renderer = createActivityRenderer(containerEl, {
      ...baseProps,
      plugins: basePlugins,
      initialView: 'timelineDay',
      height: 'auto',
      events: Array.from({ length: 8 }, (_, i) => ({ title: `event ${i}`, start: '2024-01-03' })),
    })
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()
    const { height } = containerEl.getBoundingClientRect()
    expect(height).toBeGreaterThan(150)

    renderer.render('hidden')
    await waitForSettle()
    renderer.render('visible')
    await waitForSettle()
    expect(containerEl.getBoundingClientRect().height).toBeCloseTo(height, 0)
  })

  async function testScrollAcrossActivity(calendarOptions: object, {
    isStrict = false,
    scrollsDown = false, // also scrolls down, through the resources
    navigateWhileHidden = false,
    expectsScrollReset = false, // back to scrollTime's left (0), instead of where the user scrolled
  } = {}) {
    const containerEl = createContainer()
    const calendarRef: { current: any } = { current: null }
    const renderer = createActivityRenderer(containerEl, {
      ...baseProps,
      ref: calendarRef,
      plugins: basePlugins,
      scrollTime: '00:00', // the initial scroll is to the start
      ...calendarOptions,
    }, isStrict)
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()
    const scrollerEl = getTimeScroller(containerEl)
    expect(scrollerEl.scrollLeft).toBe(0) // the initial scroll
    expect(scrollerEl.scrollWidth).toBeGreaterThan(scrollerEl.clientWidth + 100)

    await wheelScroll(scrollerEl, 0, 80)
    if (scrollsDown) {
      await wheelScroll(scrollerEl, 100)
    }
    const scrolledLeft = scrollerEl.scrollLeft
    const scrolledTop = scrollerEl.scrollTop
    expect(scrolledLeft).toBeGreaterThan(0)
    expect(scrolledTop > 0).toBe(scrollsDown)

    const calendarApi = calendarRef.current.getApi() // a hidden <Activity> detaches refs
    renderer.render('hidden')
    await waitForSettle()

    if (navigateWhileHidden) {
      calendarApi.next()
      await waitForSettle()
    }

    renderer.render('visible')
    await waitForSettle()

    expect(scrollerEl.scrollLeft).toBe(expectsScrollReset ? 0 : scrolledLeft)
    expect(Math.abs(scrollerEl.scrollTop - scrolledTop)).toBeLessThanOrEqual(1)
  }
})

/*
Neither a plain re-render nor hiding and showing may re-render the layouts (see
standard/packages/vanilla-tests/src/calendar-lifecycle/activity-rerender.ts)
*/
describe.skipIf(!isForceReact)('timeline render hooks across a hidden <Activity>', () => {
  let root: any

  afterEach(() => {
    root?.unmount()
    root = undefined
  })

  it.each(['timelineDay', 'resourceTimelineDay'])('calls tableClass no more in %s', async (initialView) => {
    let callCnt = 0
    const renderer = createActivityRenderer(createContainer(), {
      ...baseProps,
      plugins: basePlugins,
      initialView,
      resources: [{ id: 'a', title: 'Resource A' }],
      tableClass: () => {
        callCnt++
        return ''
      },
    })
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()
    expect(callCnt).toBeGreaterThan(0) // the hook is in use

    let settledCallCnt = callCnt
    renderer.render('visible')
    await waitForSettle()
    expect(callCnt - settledCallCnt).toBe(0)

    settledCallCnt = callCnt
    renderer.render('hidden')
    await waitForSettle()
    renderer.render('visible')
    await waitForSettle()
    expect(callCnt - settledCallCnt).toBe(0)
  })
})

/*
With height:auto, the window's height sizes the virtualized rows. It's read again when an <Activity>
is shown, and the rows re-rendered for it
*/
describe.skipIf(!isForceReact)('timeline virtualization across a hidden <Activity>', () => {
  let root: any
  let innerHeightDescriptor: PropertyDescriptor | undefined

  afterEach(() => {
    root?.unmount()
    root = undefined
    if (innerHeightDescriptor) {
      Object.defineProperty(window, 'innerHeight', innerHeightDescriptor)
      innerHeightDescriptor = undefined
    }
  })

  it('renders rows for a window that grew while hidden', async () => {
    const containerEl = createContainer()
    const resources = Array.from({ length: 100 }, (_, i) => (
      { id: `r${String(i).padStart(3, '0')}`, title: `Resource ${i}` }
    ))
    const renderer = createActivityRenderer(containerEl, {
      ...baseProps,
      plugins: basePlugins,
      initialView: 'resourceTimelineDay',
      height: 'auto',
      virtualization: true,
      resources,
    })
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()

    renderer.render('hidden')
    await waitForSettle()
    innerHeightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight')
    Object.defineProperty(window, 'innerHeight', { value: 3000, configurable: true }) // grew while hidden
    renderer.render('visible')
    await waitForSettle()

    // the rows rendered reach down at least the window's height from the top of the rows
    const cellRects = queryParts(containerEl, 'resourceCell').map((cellEl) => cellEl.getBoundingClientRect())
    const rowsTop = Math.min(...cellRects.map((rect) => rect.top))
    const lowestBottom = Math.max(...cellRects.map((rect) => rect.bottom))

    expect(lowestBottom - rowsTop).toBeGreaterThanOrEqual(3000)
  })
})

/*
Shown again, a lane's events report their height from their layout effect before the lane's own
effect runs. The lane once dropped that report, so a row kept the height of events removed while hidden
*/
describe.skipIf(!isForceReact)('resource timeline row heights across a hidden <Activity>', () => {
  let root: any

  afterEach(() => {
    root?.unmount()
    root = undefined
  })

  it('fits a row to its events after they changed while hidden', async () => {
    const calendarRef = { current: null as any }
    const props = {
      ...baseProps,
      ref: calendarRef,
      plugins: basePlugins,
      initialView: 'resourceTimelineDay',
      virtualization: true,
      resources: [{ id: 'a', title: 'Resource A' }, { id: 'b', title: 'Resource B' }],
      events: Array.from({ length: 6 }, (_, i) => ({
        id: String(i), resourceId: 'a', title: `event ${i}`, start: '2024-01-03T08:00:00', end: '2024-01-03T10:00:00',
      })),
    }
    const containerEl = createContainer()
    const renderer = createActivityRenderer(containerEl, props)
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()
    const getLaneHeight = () => getResourceLane(containerEl, 'a').getBoundingClientRect().height
    const tallHeight = getLaneHeight()
    const shortHeight = getResourceLane(containerEl, 'b').getBoundingClientRect().height
    expect(tallHeight).toBeGreaterThan(shortHeight * 2) // the stack makes the row tall

    const calendarApi = calendarRef.current.getApi() // <Activity> detaches refs while hidden
    renderer.render('hidden')
    await waitForSettle()
    react.flushSync(() => {
      for (const event of calendarApi.getEvents()) {
        event.remove()
      }
    })
    await waitForSettle()
    renderer.render('visible')
    await waitForSettle()

    expect(getLaneHeight()).toBeLessThan(tallHeight / 2)
  })
})

/*
A resource's row grows with its cell's content, here changed while the calendar was hidden. Shown again,
the cells re-report their kept heights before the layout's effects run, and the layout's handlers drop
those, but the new height is measured afterwards, so the row still fits it
*/
describe.skipIf(!isForceReact)('resource area row heights across a hidden <Activity>', () => {
  let root: any

  afterEach(() => {
    root?.unmount()
    root = undefined
  })

  // without hiding too, to show the row follows the label at all
  it.each([false, true])('fits a row to a resource label that grew (hidden: %s)', async (isHidden) => {
    const calendarRef = { current: null as any }
    const props = {
      ...baseProps,
      ref: calendarRef,
      plugins: basePlugins,
      initialView: 'resourceTimelineDay',
      resources: [{ id: 'a', title: 'A', labelHeight: 20 }, { id: 'b', title: 'B', labelHeight: 20 }],
      resourceCellContent: (arg: any) => ({
        html: `<div style="height:${arg.resource.extendedProps.labelHeight}px">${arg.resource.title}</div>`,
      }),
    }
    const containerEl = createContainer()
    const renderer = createActivityRenderer(containerEl, props)
    root = renderer.root

    renderer.render('visible')
    await waitForSettle()
    const getLaneHeight = (id: string) => getResourceLane(containerEl, id).getBoundingClientRect().height
    const shortHeight = getLaneHeight('a')

    const calendarApi = calendarRef.current.getApi() // <Activity> detaches refs while hidden
    if (isHidden) {
      renderer.render('hidden')
      await waitForSettle()
    }
    react.flushSync(() => {
      calendarApi.getResourceById('a').setExtendedProp('labelHeight', 120)
    })
    await waitForSettle()
    renderer.render('visible')
    await waitForSettle()

    expect(getLaneHeight('a')).toBeGreaterThan(shortHeight + 80) // the time lane follows the label's row
    expect(Math.abs(getLaneHeight('b') - shortHeight)).toBeLessThanOrEqual(1)
  })
})
