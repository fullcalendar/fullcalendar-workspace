import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { initCalendar } from '../lib/calendar'
import { isForceReact } from '../lib/env'
import { DayGridModel } from '../lib/models/day-grid'
import { TimeGridModel } from '../lib/models/time-grid'
import { queryPart, queryParts } from '../lib/models/events'
import { getRectCenter, pointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
Identity locks for the day-table slicing pipeline (planning/phase-7b-day-table-plan.md, section
4.2, "Standard, view-render/day-table-identity.ts"). Each probe re-renders the view body without
changing any slicing input (or with one input change, for drag/add/option), and the render-hook
call counts it causes may go down with the rewrite but never up. The counts were recorded from the
code before phase 7b, per hook and per runtime, with the commit that added this file.

The tick probes first prove they reached the view body: a cell/lane class hook must move, and the
now indicator or today marker must move. The render() probe can't (see its comment): it proves it
reached the events' content hooks instead.

The test plugin's part classes (see lib/parts.ts) are strings, which core joins with these specs'
counting hooks into one function per option. That function calls the counting hook once per call,
so the counts are the hooks' own.
*/

const HOOK_NAMES = [
  'eventClass', 'eventInnerClass', 'rowEventClass', 'columnEventClass', 'eventContent',
  'eventDidMount', 'eventWillUnmount',
  'backgroundEventClass', 'backgroundEventDidMount', 'backgroundEventWillUnmount',
  'dayCellClass', 'dayLaneClass', 'moreLinkClass',
]

const LIFECYCLE_HOOK_NAMES = [
  'eventDidMount', 'eventWillUnmount', 'backgroundEventDidMount', 'backgroundEventWillUnmount',
]

type Counts = { [hookName: string]: number }
type Recorded = { [hookName: string]: number | { preact: number, react: number } }

// 20 events in the week of Jan 14-20, 2024: two timed a day (overlapping on the 17th, for a
// timeGrid more-link), three all-day, one multi-day, a timed and an all-day background
const EVENTS = buildEvents()

const BASE_OPTIONS: CalendarOptions = {
  timeZone: 'UTC',
  initialDate: '2024-01-17',
  scrollTime: '08:00',
  height: 700,
  editable: true,
  selectable: true,
  selectMirror: true,
  nowIndicator: true,
  now: '2026-06-10T10:00:30Z', // half a minute before the next tick, so none falls in a spec
  dayMaxEvents: 3, // the 17th has four events in dayGridMonth, so a more-link
  eventMaxStack: 1, // the 17th's overlapping timed events make a timeGrid more-link
  events: EVENTS,
}

/*
Recorded per hook from today's code. A value may be one number, or one per runtime
*/
const RECORDED: { [viewType: string]: { [probe: string]: Recorded } } = {
  dayGridMonth: {
    // nothing in the view re-executes: CalendarInner is memoized on its props and the props are the
    // same. only eventContent re-runs, through the RenderId bump that CustomContent subscribes to
    render: {
      eventClass: 0, eventInnerClass: 0, rowEventClass: 0, columnEventClass: 0, eventContent: 17,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 0, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 0, dayLaneClass: 0, moreLinkClass: 0,
    },
    // every row re-renders with the new todayRange; the events of the two flipped days re-run
    // their class and content hooks (isToday changes)
    dayTick: {
      eventClass: 4, eventInnerClass: 4, rowEventClass: 1, columnEventClass: 0, eventContent: 4,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 1, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 42, dayLaneClass: 0, moreLinkClass: 1,
    },
    // the dragged event's row re-renders per pointer move. no mirror: dayGrid highlights a drag
    drag: {
      eventClass: 2, eventInnerClass: 2, rowEventClass: 0, columnEventClass: 0, eventContent: 2,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 0, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 168, dayLaneClass: 0, moreLinkClass: 4,
    },
    // a store change rebuilds every seg of the view
    addEvent: {
      eventClass: 18, eventInnerClass: 18, rowEventClass: 4, columnEventClass: 0, eventContent: 1,
      eventDidMount: 1, eventWillUnmount: 0,
      backgroundEventClass: 1, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 49, dayLaneClass: 0, moreLinkClass: 1,
    },
    // a new context re-renders everything, without remounting
    option: {
      eventClass: 17, eventInnerClass: 17, rowEventClass: 4, columnEventClass: 0, eventContent: 17,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 1, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 42, dayLaneClass: 0, moreLinkClass: 1,
    },
  },
  timeGridWeek: {
    // as for dayGridMonth: only eventContent, through RenderId
    render: {
      eventClass: 0, eventInnerClass: 0, rowEventClass: 0, columnEventClass: 0, eventContent: 18,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 0, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 0, dayLaneClass: 0, moreLinkClass: 0,
    },
    // every column re-renders (new nowDate and now-indicator segs), no event hook re-runs
    minuteTick: {
      eventClass: 0, eventInnerClass: 0, rowEventClass: 0, columnEventClass: 0, eventContent: 0,
      eventDidMount: 0, eventWillUnmount: 0,
      backgroundEventClass: 0, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 7, dayLaneClass: 7, moreLinkClass: 1,
    },
    // eventDidMount: the drag mirror. eventWillUnmount: the selection mirror (the drag start
    // unselects) and the drag mirror
    drag: {
      eventClass: 22, eventInnerClass: 22, rowEventClass: 4, columnEventClass: 18, eventContent: 6,
      eventDidMount: 1, eventWillUnmount: 2,
      backgroundEventClass: 3, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 7, dayLaneClass: 49, moreLinkClass: 7,
    },
    // QUIRK: the selection mirror remounts (1 of the 2 eventDidMount, the eventWillUnmount): a
    // store change rebuilds eventUiBases, a dependency of the selection slice, which re-fabricates
    // the selection's instance id. the other eventDidMount is the added event
    addEvent: {
      eventClass: 19, eventInnerClass: 19, rowEventClass: 4, columnEventClass: 15, eventContent: 2,
      eventDidMount: 2, eventWillUnmount: 1,
      backgroundEventClass: 3, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 7, dayLaneClass: 7, moreLinkClass: 1,
    },
    // QUIRK: the selection mirror remounts here too: the selection slice depends on the context,
    // which an option change replaces
    option: {
      eventClass: 18, eventInnerClass: 18, rowEventClass: 4, columnEventClass: 14, eventContent: 18,
      eventDidMount: 1, eventWillUnmount: 1,
      backgroundEventClass: 3, backgroundEventDidMount: 0, backgroundEventWillUnmount: 0,
      dayCellClass: 7, dayLaneClass: 7, moreLinkClass: 1,
    },
  },
}

describe('day-table identity', () => {
  describe('dayGridMonth', () => {
    const viewOptions: CalendarOptions = {
      ...BASE_OPTIONS,
      initialView: 'dayGridMonth',
    }
    const recorded = RECORDED.dayGridMonth

    // an all-day selection, a highlight (no mirror in dayGrid)
    function select(calendar) {
      calendar.select('2024-01-23', '2024-01-25')
    }

    /*
    Vanilla's render() re-renders the root with the same data. Today that never re-executes the
    view body (CalendarInner is memoized on its props, which are equal), so no cell hook can prove the
    probe reached it; what it does reach is CustomContent's RenderId subscription, so the proof is
    eventContent re-running. Locked as a no-remount, no-class-hook probe
    */
    it('calendar.render() re-runs eventContent only, without lifecycle calls', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.render()
      await waitForSettle()

      expect(counts.eventContent || 0, 'probe reached the events').toBeGreaterThan(0)
      expectCountsWithin(counts, recorded.render, LIFECYCLE_HOOK_NAMES)
    })

    // useNow('day') re-renders the body with a new todayRange while every slicing input is unchanged
    it('a day tick across midnight re-executes the view body without lifecycle calls', async () => {
      useFakeClock(new Date('2024-01-17T23:59:00Z'))

      const { calendar, counts } = await initCounted({ ...viewOptions, now: undefined }, select)

      expect(getTodayCellDates(calendar)).toEqual(['2024-01-17'])

      vi.advanceTimersByTime(2 * 60 * 1000)
      await waitForSettle()

      expect(getTodayCellDates(calendar), 'probe reached the body').toEqual(['2024-01-18'])
      expect(counts.dayCellClass || 0, 'probe reached the body').toBeGreaterThan(0)
      expectCountsWithin(counts, recorded.dayTick, LIFECYCLE_HOOK_NAMES)
    })

    // a drag within the event's own cell: a highlight during the drag, no date change on drop
    it('dragging an event', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)
      const eventEl = new DayGridModel(calendar.el).getEventEls()[0]

      await dragBy(eventEl, 25)

      expectCountsWithin(counts, recorded.drag, LIFECYCLE_HOOK_NAMES)
    })

    it('adding an event', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.addEvent({ title: 'Added', start: '2024-01-24T16:00:00', end: '2024-01-24T17:00:00' })
      await waitForSettle()

      expectCountsWithin(counts, recorded.addEvent)
    })

    it('an unrelated option change', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.setOption('dragScroll', false)
      await waitForSettle()

      expectCountsWithin(counts, recorded.option)
    })
  })

  describe('timeGridWeek', () => {
    const viewOptions: CalendarOptions = {
      ...BASE_OPTIONS,
      initialView: 'timeGridWeek',
    }
    const recorded = RECORDED.timeGridWeek

    // a timed selection, rendered as a mirror event (selectMirror) with a fabricated instance
    function select(calendar) {
      calendar.select('2024-01-17T15:00:00Z', '2024-01-17T16:00:00Z')
    }

    // see the dayGridMonth probe
    it('calendar.render() re-runs eventContent only, without lifecycle calls', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.render()
      await waitForSettle()

      expect(counts.eventContent || 0, 'probe reached the events').toBeGreaterThan(0)
      expectCountsWithin(counts, recorded.render, LIFECYCLE_HOOK_NAMES)
    })

    // useNow('minute') (nowIndicator) re-renders the body with a new nowDate while every slicing
    // input is unchanged. the now indicator's segs are rebuilt every render today
    it('a minute tick re-executes the view body without lifecycle calls', async () => {
      useFakeClock(new Date('2024-01-17T10:15:30Z'))

      const { calendar, counts } = await initCounted({ ...viewOptions, now: undefined }, select)
      const lineTopBefore = getNowIndicatorLineTop(calendar)

      vi.advanceTimersByTime(60 * 1000)
      await waitForSettle()

      const lineTopAfter = getNowIndicatorLineTop(calendar)
      expect(lineTopAfter, 'probe reached the body').toBeGreaterThan(lineTopBefore)
      expect(counts.dayLaneClass || 0, 'probe reached the body').toBeGreaterThan(0)
      expectCountsWithin(counts, recorded.minuteTick, LIFECYCLE_HOOK_NAMES)
    })

    // a timed event dragged an hour down its own column: a mirror in the column during the drag.
    // the drag start unselects the date selection, so its mirror unmounts
    it('dragging an event', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)
      const eventEl = new TimeGridModel(calendar.el).getEventEls()[0]

      await dragBy(eventEl, 60)

      expectCountsWithin(counts, recorded.drag, LIFECYCLE_HOOK_NAMES)
    })

    it('adding an event', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.addEvent({ title: 'Added', start: '2024-01-18T16:00:00', end: '2024-01-18T17:00:00' })
      await waitForSettle()

      expectCountsWithin(counts, recorded.addEvent)
    })

    it('an unrelated option change', async () => {
      const { calendar, counts } = await initCounted(viewOptions, select)

      calendar.setOption('dragScroll', false)
      await waitForSettle()

      expectCountsWithin(counts, recorded.option)
    })
  })

  /*
  A lane without events keeps its (empty) segs while the store changes in the other lane, so its
  cells don't re-render: the Splitter gave such a lane a constant empty store. 0 is the count with
  the Splitter as well (no other input of the lane changes)
  */
  describe('timeGridWeek, a lane without events', () => {
    const noSelect = () => {}

    it('adding a timed event leaves an empty all-day lane alone', async () => {
      const { calendar, counts } = await initCounted({
        ...BASE_OPTIONS,
        initialView: 'timeGridWeek',
        events: EVENTS.filter((event) => event.start.indexOf('T') !== -1),
      }, noSelect)

      calendar.addEvent({ title: 'Added', start: '2024-01-18T16:00:00', end: '2024-01-18T17:00:00' })
      await waitForSettle()

      expect(counts.eventDidMount || 0, 'probe added the event').toBe(1)
      expect(counts.dayCellClass || 0, 'dayCellClass').toBe(0)
    })

    it('adding an all-day event leaves an empty timed lane alone', async () => {
      const { calendar, counts } = await initCounted({
        ...BASE_OPTIONS,
        initialView: 'timeGridWeek',
        events: EVENTS.filter((event) => event.start.indexOf('T') === -1 && !event.display),
      }, noSelect)

      calendar.addEvent({ title: 'Added', start: '2024-01-18', allDay: true })
      await waitForSettle()

      expect(counts.eventDidMount || 0, 'probe added the event').toBe(1)
      expect(counts.dayLaneClass || 0, 'dayLaneClass').toBe(0)
    })
  })
})

// Utils
// -------------------------------------------------------------------------------------------------

/*
Renders the calendar with counting hooks, applies the selection, lets layout settle, then clears
the counts so only the probe's calls are counted
*/
async function initCounted(
  options: CalendarOptions,
  select: (calendar: Calendar) => void,
) {
  const counts: Counts = {}
  const calendar = initCalendar({
    ...options,
    ...buildCountingOptions(counts),
  })

  select(calendar)
  await waitForSettle()

  for (const name of Object.keys(counts)) {
    delete counts[name]
  }

  return { calendar, counts }
}

// counting hooks that don't change the output: '' classes, `true` content, no-op lifecycle
function buildCountingOptions(counts: Counts): CalendarOptions {
  const options: CalendarOptions = {}

  for (const name of HOOK_NAMES) {
    if (/Content$/.test(name)) {
      options[name] = () => {
        counts[name] = (counts[name] || 0) + 1
        return true
      }
    } else if (/Class$/.test(name)) {
      options[name] = () => {
        counts[name] = (counts[name] || 0) + 1
        return ''
      }
    } else {
      options[name] = () => {
        counts[name] = (counts[name] || 0) + 1
      }
    }
  }

  return options
}

// each hook at most its recorded count. `exactNames` must match exactly (zero lifecycle calls)
function expectCountsWithin(counts: Counts, recorded: Recorded, exactNames: string[] = []) {
  for (const name of HOOK_NAMES) {
    const actual = counts[name] || 0
    const limit = resolveRecorded(recorded[name])

    if (exactNames.includes(name)) {
      expect(actual, name).toBe(limit)
    } else {
      expect(actual, name).toBeLessThanOrEqual(limit)
    }
  }
}

function resolveRecorded(value: number | { preact: number, react: number }): number {
  if (typeof value === 'number') {
    return value
  }
  return isForceReact ? value.react : value.preact
}

/*
Fakes the clock from `date` until the test finishes. Animation frames stay real, so waitForSettle
works, and the now timers (useNow) fire only when the test advances the clock
*/
function useFakeClock(date: Date): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(date)
  onTestFinished(() => {
    vi.useRealTimers()
  })
}

function getTodayCellDates(calendar: Calendar): string[] {
  return queryParts(calendar.el, 'dayCell')
    .filter((el) => el.getAttribute('aria-current') === 'date')
    .map((el) => el.getAttribute('data-date')!)
}

function getNowIndicatorLineTop(calendar: Calendar): number {
  return queryPart(calendar.el, 'nowIndicatorLine')!.getBoundingClientRect().top
}

// presses the event's center, moves straight down by `dy` pixels, and releases
async function dragBy(el: HTMLElement, dy: number): Promise<void> {
  const point = getRectCenter(el.getBoundingClientRect())
  await pointer.press(point, async () => {
    await pointer.move({ x: point.x, y: point.y + dy })
    await waitForSettle()
  })
  await waitForSettle()
}

function buildEvents() {
  const events: { title: string, start: string, end?: string, display?: string }[] = []

  for (let day = 14; day <= 20; day += 1) {
    const dayStr = `2024-01-${day}`
    const secondStart = day === 17 ? '09:30:00' : '13:00:00' // overlaps the first on the 17th

    events.push(
      { title: `Morning ${day}`, start: `${dayStr}T09:00:00`, end: `${dayStr}T10:30:00` },
      { title: `Second ${day}`, start: `${dayStr}T${secondStart}`, end: `${dayStr}T14:00:00` },
    )
  }

  events.push(
    { title: 'All-day 15', start: '2024-01-15' },
    { title: 'All-day 17', start: '2024-01-17' },
    { title: 'All-day 19', start: '2024-01-19' },
    { title: 'Multi-day', start: '2024-01-16', end: '2024-01-19' },
    { title: 'Timed bg', start: '2024-01-17T11:00:00', end: '2024-01-17T12:00:00', display: 'background' },
    { title: 'All-day bg', start: '2024-01-18', display: 'background' },
  )

  return events
}
