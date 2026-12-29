/// <reference types="vitest/globals" />
import React, { Activity, Suspense, StrictMode, act, createRef, startTransition, useState } from 'react'
import { render as rtlRender } from '@testing-library/react'

/*
React lifecycle cases the vanilla specs can't reach: Strict Mode replays, <Activity>, Suspense.
Only works on build dist code!
*/
import FullCalendar, { CalendarController } from '../dist/index'
import dayGridPlugin from '../dist/daygrid'
import timeGridPlugin from '../dist/timegrid'

const OPTIONS = {
  plugins: [dayGridPlugin, timeGridPlugin],
  initialView: 'timeGridWeek',
  nowIndicator: true, // a second timer, on top of the calendar's own day timer
  now: '2026-06-10T10:00:30Z', // half a minute before that timer fires, so it's always a long one
}

// Start at noon so the next minute and midnight are both more than a second away.
const TIMER_OPTIONS = { ...OPTIONS, now: () => new Date('2024-01-15T12:00:00') }

// Long-timer tracking
// -------------------------------------------------------------------------------------------------
// FullCalendar's now-timers wait up to a day. Counting only timers of 1s or more ignores React's
// own scheduling and test utilities

let liveLongTimers: Set<unknown>
let origSetTimeout: typeof setTimeout
let origClearTimeout: typeof clearTimeout

beforeEach(() => {
  liveLongTimers = new Set()
  origSetTimeout = globalThis.setTimeout
  origClearTimeout = globalThis.clearTimeout

  globalThis.setTimeout = ((callback: (...args: any[]) => void, ms = 0, ...args: any[]) => {
    const id = origSetTimeout(() => {
      liveLongTimers.delete(id)
      callback(...args)
    }, ms)

    if (ms >= 1000) {
      liveLongTimers.add(id)
    }

    return id
  }) as typeof setTimeout

  globalThis.clearTimeout = ((id: any) => {
    liveLongTimers.delete(id)
    origClearTimeout(id)
  }) as typeof clearTimeout
})

afterEach(() => {
  // clear leftovers, so a leaking spec doesn't keep the test process alive
  for (const id of liveLongTimers) {
    origClearTimeout(id as any)
  }

  globalThis.setTimeout = origSetTimeout
  globalThis.clearTimeout = origClearTimeout
})

function waitReal(ms: number): Promise<void> {
  return new Promise((resolve) => origSetTimeout(resolve, ms))
}

const neverResolves = new Promise(() => {})

function Suspender(): React.ReactNode {
  throw neverResolves
}

const EVENTS = [{ id: '1', title: 'original', start: '2024-01-15T10:00:00' }] // stable

// Specs
// -------------------------------------------------------------------------------------------------
// Each runs twice: plainly, and in Strict Mode, which mounts, unmounts and mounts again on first
// render, and invokes render twice. Remounts are what <Activity> does too

describe.each([
  { mode: 'normally', isStrict: false },
  { mode: 'in Strict Mode', isStrict: true },
])('$mode', ({ isStrict }) => {
  const renderFactor = isStrict ? 2 : 1 // Strict Mode invokes each render twice

  function render(ui: React.ReactElement) {
    return rtlRender(ui, { wrapper: isStrict ? StrictMode : undefined })
  }

  it('clears its long timers on unmount', () => {
    const { unmount } = render(<FullCalendar {...TIMER_OPTIONS} />)

    expect(liveLongTimers.size).toBe(2) // the calendar's day timer and the now-indicator's

    unmount()
    expect(liveLongTimers.size).toBe(0)
  })

  // #8112 bug 1: hiding runs the cleanups, then a re-render while hidden re-armed the timers, and
  // removing the hidden calendar ran no cleanup. The timers kept the calendar alive forever
  it('#8112: hiding in <Activity>, re-rendering, then unmounting leaves no long timers', () => {
    function App({ isShown, revision }: { isShown: boolean, revision: number }) {
      return (
        <Activity mode={isShown ? 'visible' : 'hidden'}>
          <FullCalendar
            {...TIMER_OPTIONS}
            plugins={[...TIMER_OPTIONS.plugins]} // a new array each render, like an inline prop would be
            dayCellClass={`revision-${revision}`}
          />
        </Activity>
      )
    }

    const { rerender, unmount } = render(<App isShown revision={0} />)
    expect(liveLongTimers.size).toBe(2)

    rerender(<App isShown={false} revision={0} />)
    expect(liveLongTimers.size).toBe(0)

    rerender(<App isShown={false} revision={1} />)
    expect(liveLongTimers.size).toBe(0)

    rerender(<App isShown revision={1} />)
    expect(liveLongTimers.size).toBe(2)

    rerender(<App isShown={false} revision={1} />)
    unmount()
    expect(liveLongTimers.size).toBe(0)
  })

  // a render discarded because a sibling suspended must not arm timers, which nothing would clear
  it('#8092: a render discarded by Suspense leaves no long timers', async () => {
    const { unmount } = render(
      <Suspense fallback={<div>loading</div>}>
        <FullCalendar {...OPTIONS} />
        <Suspender />
      </Suspense>,
    )

    await act(async () => {})
    expect(liveLongTimers.size).toBe(0)

    unmount()
    expect(liveLongTimers.size).toBe(0)
  })

  // #8092: an async fetch started by a discarded render delivered its result to a component that never
  // mounted. React warned "Can't perform a React state update on a component that hasn't mounted yet"
  it('#8092: an async fetch from a render discarded by Suspense updates nothing', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const { unmount } = render(
        <Suspense fallback={<div>loading</div>}>
          <FullCalendar
            {...OPTIONS}
            events={(_info, successCallback) => {
              origSetTimeout(() => successCallback([]), 10)
            }}
          />
          <Suspender />
        </Suspense>,
      )

      await act(() => waitReal(50))
      unmount()

      expect(consoleErrorSpy.mock.calls.map(String).join('\n')).not.toMatch(/state update/i)
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it('renders the events of an async fetch that resolves after mount', async () => {
    const { container, unmount } = render(
      <FullCalendar
        {...OPTIONS}
        initialDate="2024-01-15"
        events={(_info, successCallback) => {
          origSetTimeout(() => successCallback(EVENTS), 10)
        }}
      />,
    )

    expect(container.textContent).not.toContain('original')
    await act(() => waitReal(50))
    expect(container.textContent).toContain('original')

    unmount()
  })

  // a change made while hidden is applied when shown, from a layout effect, where React forbids
  // flushSync. The render that shows the calendar already has the change, so no second render follows
  it('applies an event change made while hidden in <Activity> when shown, in one render, without flushSync', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const calendarRef = createRef<any>()
    let rootRenderCnt = 0
    const rootClass = () => { // the root's class callback runs once per render of the calendar
      rootRenderCnt++
      return ''
    }

    function App({ isShown }: { isShown: boolean }) {
      return (
        <Activity mode={isShown ? 'visible' : 'hidden'}>
          <FullCalendar
            {...OPTIONS}
            ref={calendarRef}
            initialDate="2024-01-15"
            events={EVENTS}
            class={rootClass}
          />
        </Activity>
      )
    }

    try {
      const { rerender, container, unmount } = render(<App isShown />)
      const calendarApi = calendarRef.current.getApi()

      rerender(<App isShown={false} />)
      act(() => {
        calendarApi.getEventById('1').setProp('title', 'changed')
      })
      rootRenderCnt = 0
      rerender(<App isShown />)

      expect(container.textContent).toContain('changed')
      expect(rootRenderCnt).toBe(renderFactor)
      expect(consoleErrorSpy.mock.calls.map(String).join('\n')).not.toMatch(/flushSync/)
      unmount()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  // with no parent render to pick it up, showing the calendar catches up on the change itself
  it('applies an event change made while hidden in <Activity> when shown without a parent render', () => {
    const calendarRef = createRef<any>()
    let setIsShown: (isShown: boolean) => void
    const calendarEl = ( // the same element each render, so React can skip re-rendering it
      <FullCalendar {...OPTIONS} ref={calendarRef} initialDate="2024-01-15" events={EVENTS} />
    )

    function App() {
      const [isShown, _setIsShown] = React.useState(true)
      setIsShown = _setIsShown
      return <Activity mode={isShown ? 'visible' : 'hidden'}>{calendarEl}</Activity>
    }

    const { container, unmount } = render(<App />)
    const calendarApi = calendarRef.current.getApi()

    act(() => setIsShown(false))
    act(() => {
      calendarApi.getEventById('1').setProp('title', 'changed')
    })
    act(() => setIsShown(true))

    expect(container.textContent).toContain('changed')
    unmount()
  })

  // a day that passed while hidden refreshes "today" when shown
  it('refreshes today when shown in <Activity> after the day changed while hidden', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2024-01-15T12:00:00'))

    function App({ isShown }: { isShown: boolean }) {
      return (
        <Activity mode={isShown ? 'visible' : 'hidden'}>
          <FullCalendar {...OPTIONS} now={undefined} initialView="dayGridMonth" initialDate="2024-01-15" />
        </Activity>
      )
    }

    try {
      const { rerender, container, unmount } = render(<App isShown />)
      expect(container.querySelector('[aria-current="date"]')?.getAttribute('data-date')).toBe('2024-01-15')

      rerender(<App isShown={false} />)
      vi.setSystemTime(new Date('2024-01-16T12:00:00'))
      rerender(<App isShown />)

      expect(container.querySelector('[aria-current="date"]')?.getAttribute('data-date')).toBe('2024-01-16')
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })
})

// Specs without a Strict Mode variant
// -------------------------------------------------------------------------------------------------
// Controller binding and `loading` timing. Strict Mode, where relevant, is part of the spec

it('binds a CalendarController after Strict Mode replays the mount, and unbinds on unmount', () => {
  const controller = new CalendarController()
  const { unmount } = rtlRender(
    <StrictMode>
      <FullCalendar {...OPTIONS} controller={controller} />
    </StrictMode>,
  )

  expect(controller.view?.type).toBe('timeGridWeek')

  unmount()
  expect(controller.view).toBeUndefined()
})

// a controller from a render React discards was bound by a later fetch, after the calendar unmounted.
// only committed controllers are bound
it('never binds a controller from a render that did not commit', async () => {
  const controllerA = new CalendarController()
  const controllerB = new CalendarController()
  const neverResolves = new Promise(() => {})
  let setState: (state: { controller: CalendarController, isSuspended: boolean }) => void

  function Suspender({ isSuspended }: { isSuspended: boolean }): React.ReactNode {
    if (isSuspended) {
      throw neverResolves
    }
    return null
  }

  function App() {
    const [state, _setState] = useState({ controller: controllerA, isSuspended: false })
    setState = _setState

    return (
      <Suspense fallback={<div>loading</div>}>
        <FullCalendar
          {...OPTIONS}
          controller={state.controller}
          // a new source for the discarded render, which starts a fetch that resolves later
          events={state.isSuspended ? (_info, successCallback) => {
            origSetTimeout(() => successCallback([]), 10)
          } : []}
        />
        <Suspender isSuspended={state.isSuspended} />
      </Suspense>
    )
  }

  const { unmount } = rtlRender(<App />)
  expect(controllerA.view?.type).toBe('timeGridWeek')

  // a transition keeps showing the committed UI, and discards the suspended render
  await act(async () => {
    startTransition(() => {
      setState({ controller: controllerB, isSuspended: true })
    })
  })
  expect(controllerA.view?.type).toBe('timeGridWeek')
  expect(controllerB.view).toBeUndefined()

  unmount()
  expect(controllerA.view).toBeUndefined()
  expect(controllerB.view).toBeUndefined()

  await act(() => new Promise((resolve) => origSetTimeout(resolve, 50))) // the fetch resolves
  expect(controllerA.view).toBeUndefined()
  expect(controllerB.view).toBeUndefined()
})

// the replacement must be bound before CalendarInner emits datesSet for the same commit
it('calls a replacement controller\'s date-change handler for the commit that binds it', () => {
  const handleDateChangeA = vi.fn()
  const handleDateChangeB = vi.fn()
  const controllerA = new CalendarController(handleDateChangeA)
  const controllerB = new CalendarController(handleDateChangeB)

  const { rerender } = rtlRender(<FullCalendar {...OPTIONS} controller={controllerA} />)
  handleDateChangeA.mockClear()

  rerender(<FullCalendar {...OPTIONS} controller={controllerB} weekends={false} />)

  expect(handleDateChangeA).not.toHaveBeenCalled()
  expect(handleDateChangeB).toHaveBeenCalled()
  expect(controllerA.view).toBeUndefined()
  expect(controllerB.view?.type).toBe('timeGridWeek')
})

// like the Activity specs above, but the change comes from an effect held while hidden (`loading`),
// which the now-timer's catch-up runs when shown
it('runs a held `loading` callback that changes an event, without calling flushSync in a lifecycle', async () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const calendarRef = createRef<any>()
  const fetchEvents = (_info, successCallback) => { // stable
    origSetTimeout(() => successCallback(EVENTS), 10)
  }
  // `this` is the calendar API. the ref is detached while <Activity> shows the calendar again
  const handleLoading = function (this: any, isLoading: boolean) {
    if (!isLoading) {
      this.getEventById('1')?.setProp('title', 'changed')
    }
  }

  function App({ isShown }: { isShown: boolean }) {
    return (
      <Activity mode={isShown ? 'visible' : 'hidden'}>
        <FullCalendar
          {...OPTIONS}
          ref={calendarRef}
          initialDate="2024-01-15"
          events={fetchEvents}
          loading={handleLoading}
        />
      </Activity>
    )
  }

  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2024-01-15T12:00:00'))

  try {
    const { rerender, unmount } = rtlRender(<App isShown />)

    rerender(<App isShown={false} />)
    await act(() => new Promise((resolve) => origSetTimeout(resolve, 50))) // the fetch resolves while hidden
    vi.setSystemTime(new Date('2024-01-16T12:00:00')) // so showing refreshes now
    rerender(<App isShown />)

    expect(calendarRef.current.getApi().getEventById('1').title).toBe('changed')
    expect(consoleErrorSpy.mock.calls.map(String).join('\n')).not.toMatch(/flushSync/)
    unmount()
  } finally {
    vi.useRealTimers()
    consoleErrorSpy.mockRestore()
  }
})

// the `loading` callback runs after the commit, so it may set a parent's state. During render, React
// would warn "Cannot update a component while rendering a different component"
it('calls `loading` outside of render, so it can set state', async () => {
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const loadingCalls: boolean[] = []
  // stable, because a new function each render would refetch on every render
  const fetchEvents = (_info, successCallback) => {
    origSetTimeout(() => successCallback([]), 10)
  }

  function App() {
    const [, setIsLoading] = useState(false)

    return (
      <FullCalendar
        {...OPTIONS}
        events={fetchEvents}
        loading={(isLoading) => {
          loadingCalls.push(isLoading)
          setIsLoading(isLoading)
        }}
      />
    )
  }

  try {
    const { unmount } = rtlRender(<App />)
    await act(() => new Promise((resolve) => origSetTimeout(resolve, 50)))
    unmount()

    expect(loadingCalls).toEqual([true, false])
    expect(consoleErrorSpy.mock.calls.map(String).join('\n')).not.toMatch(/while rendering a different component/)
  } finally {
    consoleErrorSpy.mockRestore()
  }
})

// a change made while hidden, then picked up only by a render React discards (a transition that
// suspends), must still show once the calendar is shown again, even if it doesn't re-render then
it('shows a change made while hidden after a discarded render picked it up', async () => {
  const calendarRef = createRef<any>()
  let setState: (state: { isShown: boolean, rev: number, isSuspended: boolean }) => void
  const calendarEls = new Map<number, React.ReactElement>()

  function Suspender({ isSuspended }: { isSuspended: boolean }): React.ReactNode {
    if (isSuspended) {
      throw neverResolves
    }
    return null
  }

  function App() {
    const [state, _setState] = useState({ isShown: true, rev: 0, isSuspended: false })
    setState = _setState
    // the same element for a rev, so showing the calendar again doesn't re-render it
    if (!calendarEls.has(state.rev)) {
      calendarEls.set(state.rev, (
        <FullCalendar
          {...OPTIONS}
          ref={calendarRef}
          initialDate="2024-01-15"
          events={EVENTS}
          dayCellClass={`rev-${state.rev}`}
        />
      ))
    }
    return (
      <Activity mode={state.isShown ? 'visible' : 'hidden'}>
        <Suspense fallback={<div>loading</div>}>
          {calendarEls.get(state.rev)}
          <Suspender isSuspended={state.isSuspended} />
        </Suspense>
      </Activity>
    )
  }

  const { container, unmount } = rtlRender(<App />)
  const calendarApi = calendarRef.current.getApi()

  act(() => setState({ isShown: false, rev: 0, isSuspended: false }))
  act(() => {
    calendarApi.getEventById('1').setProp('title', 'changed')
  })
  // renders the calendar with the change, then suspends, so React discards it
  await act(async () => {
    startTransition(() => {
      setState({ isShown: false, rev: 1, isSuspended: true })
    })
  })
  act(() => setState({ isShown: true, rev: 0, isSuspended: false }))

  expect(container.textContent).toContain('changed')
  unmount()
})

it('fetches newly visible days once when props change in Strict Mode', () => {
  const requests: string[] = []
  const events = (info, accept) => {
    requests.push(info.endStr.slice(0, 10))
    accept([])
  }
  const calendar = (count: number) => (
    <StrictMode>
      <FullCalendar {...OPTIONS} timeZone="UTC" initialView="dayGrid" initialDate="2026-06-01"
        dayCount={count} events={events} />
    </StrictMode>
  )
  const app = rtlRender(calendar(2))
  requests.length = 0
  app.rerender(calendar(5))
  expect(requests).toEqual(['2026-06-06'])
  app.unmount()
})

it('orders plugin setup and teardown once per Strict Mode and Activity mount', () => {
  const calls: string[] = []
  class Interaction {
    constructor() {
      calls.push('interaction')
    }
    destroy() {
      calls.push('destroy')
    }
  }
  const plugins = [...OPTIONS.plugins, {
    name: 'lifecycle',
    calendarInteractions: [Interaction],
    contextInit(context) {
      calls.push('init')
      const unmount = () => {
        context.emitter.off('_unmount', unmount)
        calls.push('unmount')
      }
      context.emitter.on('_unmount', unmount)
    },
  }]
  const view = (show: boolean) => (
    <StrictMode>
      <Activity mode={show ? 'visible' : 'hidden'}>
        <FullCalendar {...OPTIONS} plugins={plugins} datesSet={() => calls.push('dates')} />
      </Activity>
    </StrictMode>
  )
  const app = rtlRender(view(true))
  const cycle = ['interaction', 'dates', 'init', 'destroy', 'unmount']
  app.rerender(view(false))
  expect(calls).toEqual([...cycle, ...cycle])
  calls.length = 0
  app.rerender(view(true))
  app.unmount()
  expect(calls).toEqual([...cycle, ...cycle])
})
