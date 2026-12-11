import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { strictModeFactor, markerKey } from 'fullcalendar/protected-api'
import { initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { isForceReact } from '@fullcalendar-tests/standard/src/lib/env'
import { DayGridModel } from '@fullcalendar-tests/standard/src/lib/models/day-grid'
import { getEventEls, getMirrorEls } from '@fullcalendar-tests/standard/src/lib/models/events'
import { TimeGridModel } from '@fullcalendar-tests/standard/src/lib/models/time-grid'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { ResourceColumnsModel } from '../lib/models/resource-columns'

/*
Identity locks for the day-table pipeline (planning/phase-7b-day-table-plan.md §4.2): how often each
render hook runs when a resource day view re-renders for reasons that leave its event segs the
same, or change only part of them. The counts are ceilings recorded per runtime (Preact and React
order commits differently); they may drop, never rise. Zero lifecycle calls where the recording
has zero are exact locks: a mirror that keeps its instance id is never remounted.

The test plugin's parts (src/lib/parts.ts) add a constant marker class to each `*Class` option.
Core joins it with the test's own function, which still runs once per call, so the counts are the
test function's calls alone.
*/

const DAY_1 = '2016-12-04' // Sunday
const RESOURCE_IDS = ['a', 'b', 'c', 'd']

const HOOK_NAMES = [
  'eventClass', 'eventInnerClass', 'eventTitleClass', 'eventTimeClass',
  'rowEventClass', 'columnEventClass', 'blockEventClass',
  'eventContent', 'eventDidMount', 'eventWillUnmount',
  'backgroundEventClass', 'backgroundEventContent', 'backgroundEventDidMount', 'backgroundEventWillUnmount',
  'dayCellClass', 'dayCellDidMount', 'dayCellWillUnmount',
  'dayLaneClass', 'dayLaneDidMount', 'dayLaneWillUnmount',
  'dayHeaderClass', 'resourceDayHeaderClass', 'moreLinkClass', 'nowIndicatorLineClass',
]

type CallCounts = { [hookName: string]: number }

/*
Recorded under Karma, before the replacement pipeline. Keyed by runtime, view and probe.
*/
const RECORDED: { [runtime: string]: { [view: string]: { [probe: string]: CallCounts } } } = {
  preact: {
    resourceTimeGridWeek: {
      'render': { eventContent: 21 },
      'minute-tick': { dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4 },
      'rename': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 5, rowEventClass: 5 },
      'other-ui': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'other-business-hours': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'fallback-leave': { blockEventClass: 1, columnEventClass: 1, dayCellClass: 3, dayCellDidMount: 1, dayCellWillUnmount: 6, dayHeaderClass: 2, dayLaneClass: 1, dayLaneDidMount: 1, dayLaneWillUnmount: 6, eventClass: 1, eventContent: 1, eventDidMount: 1, eventInnerClass: 1, eventTimeClass: 1, eventTitleClass: 1, resourceDayHeaderClass: 2 },
      'fallback-enter': { dayCellClass: 18, dayCellDidMount: 6, dayCellWillUnmount: 1, dayHeaderClass: 12, dayLaneClass: 6, dayLaneDidMount: 6, dayLaneWillUnmount: 1, eventWillUnmount: 1, nowIndicatorLineClass: 1 },
      'drag': { blockEventClass: 28, columnEventClass: 23, dayCellClass: 28, dayLaneClass: 224, eventClass: 28, eventContent: 8, eventDidMount: 6, eventInnerClass: 28, eventTimeClass: 28, eventTitleClass: 28, eventWillUnmount: 6, nowIndicatorLineClass: 32, rowEventClass: 5 },
      'add-event': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 1, eventDidMount: 1, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, rowEventClass: 5 },
      'unrelated-option': { blockEventClass: 21, columnEventClass: 16, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
    },
    resourceDayGridWeek: {
      'render': { eventContent: 21 },
      'day-tick': { blockEventClass: 2, dayCellClass: 28, dayHeaderClass: 28, eventClass: 6, eventContent: 6, eventInnerClass: 6, eventTimeClass: 6, eventTitleClass: 6, resourceDayHeaderClass: 4, rowEventClass: 2 },
      'rename': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 5, rowEventClass: 5 },
      'other-ui': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'other-business-hours': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'fallback-leave': { dayCellClass: 2, dayCellDidMount: 1, dayCellWillUnmount: 6, dayHeaderClass: 2, eventClass: 1, eventContent: 1, eventDidMount: 1, eventInnerClass: 1, eventTimeClass: 1, eventTitleClass: 1, resourceDayHeaderClass: 2 },
      'fallback-enter': { dayCellClass: 12, dayCellDidMount: 6, dayCellWillUnmount: 1, dayHeaderClass: 12, eventWillUnmount: 1 },
      'drag': { blockEventClass: 5, dayCellClass: 280, eventClass: 23, eventContent: 3, eventDidMount: 1, eventInnerClass: 23, eventTimeClass: 23, eventTitleClass: 23, eventWillUnmount: 1, rowEventClass: 5 },
      'add-event': { blockEventClass: 5, dayCellClass: 56, eventClass: 22, eventContent: 1, eventDidMount: 1, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, rowEventClass: 5 },
      'unrelated-option': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
    },
  },
  react: {
    resourceTimeGridWeek: {
      'render': { eventContent: 21 },
      'minute-tick': { dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4 },
      'rename': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 5, rowEventClass: 5 },
      'other-ui': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'other-business-hours': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 22, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'fallback-leave': { blockEventClass: 1, columnEventClass: 1, dayCellClass: 2, dayCellDidMount: 1, dayCellWillUnmount: 6, dayHeaderClass: 2, dayLaneClass: 1, dayLaneDidMount: 1, dayLaneWillUnmount: 6, eventClass: 1, eventContent: 1, eventDidMount: 1, eventInnerClass: 1, eventTimeClass: 1, eventTitleClass: 1, resourceDayHeaderClass: 2 },
      'fallback-enter': { dayCellClass: 12, dayCellDidMount: 6, dayCellWillUnmount: 1, dayHeaderClass: 12, dayLaneClass: 6, dayLaneDidMount: 6, dayLaneWillUnmount: 1, eventWillUnmount: 1, nowIndicatorLineClass: 1 },
      'drag': { blockEventClass: 28, columnEventClass: 23, dayCellClass: 28, dayLaneClass: 224, eventClass: 28, eventContent: 8, eventDidMount: 6, eventInnerClass: 28, eventTimeClass: 28, eventTitleClass: 28, eventWillUnmount: 6, nowIndicatorLineClass: 32, rowEventClass: 5 },
      'add-event': { blockEventClass: 22, columnEventClass: 17, dayCellClass: 28, dayLaneClass: 28, eventClass: 22, eventContent: 1, eventDidMount: 1, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, nowIndicatorLineClass: 4, rowEventClass: 5 },
      'unrelated-option': { blockEventClass: 21, columnEventClass: 16, dayCellClass: 28, dayHeaderClass: 28, dayLaneClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, nowIndicatorLineClass: 4, resourceDayHeaderClass: 4, rowEventClass: 5 },
    },
    resourceDayGridWeek: {
      'render': { eventContent: 21 },
      'day-tick': { blockEventClass: 2, dayCellClass: 28, dayHeaderClass: 28, eventClass: 6, eventContent: 6, eventInnerClass: 6, eventTimeClass: 6, eventTitleClass: 6, resourceDayHeaderClass: 4, rowEventClass: 2 },
      'rename': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 5, rowEventClass: 5 },
      'other-ui': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'other-business-hours': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
      'fallback-leave': { dayCellClass: 2, dayCellDidMount: 1, dayCellWillUnmount: 6, dayHeaderClass: 2, eventClass: 1, eventContent: 1, eventDidMount: 1, eventInnerClass: 1, eventTimeClass: 1, eventTitleClass: 1, resourceDayHeaderClass: 2 },
      'fallback-enter': { dayCellClass: 12, dayCellDidMount: 6, dayCellWillUnmount: 1, dayHeaderClass: 12, eventWillUnmount: 1 },
      'drag': { blockEventClass: 5, dayCellClass: 252, eventClass: 23, eventContent: 3, eventDidMount: 1, eventInnerClass: 23, eventTimeClass: 23, eventTitleClass: 23, eventWillUnmount: 1, rowEventClass: 5 },
      'add-event': { blockEventClass: 5, dayCellClass: 56, eventClass: 22, eventContent: 1, eventDidMount: 1, eventInnerClass: 22, eventTimeClass: 22, eventTitleClass: 22, rowEventClass: 5 },
      'unrelated-option': { blockEventClass: 5, dayCellClass: 28, dayHeaderClass: 28, eventClass: 21, eventContent: 21, eventInnerClass: 21, eventTimeClass: 21, eventTitleClass: 21, resourceDayHeaderClass: 4, rowEventClass: 5 },
    },
  },
}

describe('rerender counts in resource columns', () => {
  const options: CalendarOptions = {
    initialDate: DAY_1,
    scrollTime: '00:00',
    height: 700,
    editable: true,
    selectable: true,
    selectMirror: true,
    nowIndicator: true,
    dragScroll: false,
    resourceOrder: 'id',
    resources: RESOURCE_IDS.map((id) => ({ id, title: 'Resource ' + id.toUpperCase() })),
    events: buildEvents(),
  }

  // a fixed now for the specs that don't advance the clock
  const NOW_OPTIONS = { now: DAY_1 + 'T10:15:00' }

  describe.each([
    'resourceTimeGridWeek',
    'resourceDayGridWeek',
  ])('in %s', (viewType) => {
    const isTimeGrid = viewType === 'resourceTimeGridWeek'
    const recorded = RECORDED[isForceReact ? 'react' : 'preact'][viewType]

    function initCountingCalendar(counts: CallCounts, moreOptions: CalendarOptions = {}): Calendar {
      return initCalendar({ ...options, initialView: viewType, ...buildCountingOptions(counts), ...moreOptions })
    }

    // re-render probes: the view body runs again with the same inputs
    // ---------------------------------------------------------------------------------------------

    it('calls no more hooks than recorded on a plain re-render', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()

      resetCounts(counts)
      calendar.render()
      await waitForSettle()

      expectCountsAtMost(counts, recorded.render)
    })

    if (isTimeGrid) {
      // the now indicator subscribes to the minute, so a minute tick re-renders the view body
      // (proven by dayLaneClass running again) with every seg input unchanged
      it('calls no more hooks than recorded on a minute tick', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
        onTestFinished(() => {
          vi.useRealTimers()
        })
        vi.setSystemTime(new Date(DAY_1 + 'T10:15:00Z'))

        const counts: CallCounts = {}
        initCountingCalendar(counts)
        await waitForSettle()

        resetCounts(counts)
        vi.advanceTimersByTime(60 * 1000)
        await waitForSettle()

        expect(counts.nowIndicatorLineClass || 0, 'the now indicator moved').toBeGreaterThan(0)
        expect(counts.dayLaneClass || 0, 'the probe reached the view body').toBeGreaterThan(0)
        expectCountsAtMost(counts, recorded['minute-tick'])
      })
    } else {
      // dayGrid subscribes to the day, so only a day change re-renders its body (proven by
      // dayCellClass running again, for the cells whose isToday flips)
      it('calls no more hooks than recorded on a day tick', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
        onTestFinished(() => {
          vi.useRealTimers()
        })
        vi.setSystemTime(new Date(DAY_1 + 'T23:59:30Z'))

        const counts: CallCounts = {}
        const calendar = initCountingCalendar(counts)
        await waitForSettle()

        resetCounts(counts)
        vi.advanceTimersByTime(60 * 1000)
        await waitForSettle()

        expect(markerKey(calendar.getCurrentData().nowDate).slice(0, 10)).toBe('2016-12-05')
        expect(counts.dayCellClass || 0, 'the probe reached the view body').toBeGreaterThan(0)
        expectCountsAtMost(counts, recorded['day-tick'])
      })
    }

    // resource changes that leave the per-resource inputs alone
    // ---------------------------------------------------------------------------------------------

    // a rename replaces the Resource object but keeps its ui and businessHours references. The
    // selection mirror keeps its fabricated instance id: no event is remounted
    it('remounts nothing and calls no more hooks than recorded when a resource is renamed', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()
      selectInResource(calendar, isTimeGrid, 'b')
      await waitForSettle()

      expect(getMirrorEls(calendar.el)).toHaveLength(isTimeGrid ? 1 : 0) // dayGrid has no selection mirror
      resetCounts(counts)
      calendar.getResourceById('b')!.setProp('title', 'Resource B2')
      await waitForSettle()

      expect(new ResourceColumnsModel(calendar.el).getResourceHeaderTitles()).toContain('Resource B2')
      expect(counts.eventDidMount || 0).toBe(0)
      expect(counts.eventWillUnmount || 0).toBe(0)
      expectCountsAtMost(counts, recorded.rename)
    })

    // re-adding a resource with the same id re-parses only it (its ui reference changes), while
    // the other resources keep their objects. setProp('eventColor') is not a UI change: it writes
    // the raw property without re-parsing ui
    it('remounts nothing and calls no more hooks than recorded when another resource\'s UI is replaced', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()
      selectInResource(calendar, isTimeGrid, 'b')
      await waitForSettle()

      const prevA = getInternalResource(calendar, 'a')
      const prevB = getInternalResource(calendar, 'b')

      resetCounts(counts)
      calendar.addResource({ id: 'a', title: 'Resource A', eventColor: 'red' }, false)
      await waitForSettle()

      // the precondition: a was re-parsed, b was not
      const nextA = getInternalResource(calendar, 'a')
      expect(nextA).not.toBe(prevA)
      expect(nextA.ui).not.toBe(prevA.ui)
      expect(getInternalResource(calendar, 'b')).toBe(prevB)
      expect(getEventColorsInResource(calendar, 'a')).toEqual(['red'])

      expect(counts.eventDidMount || 0).toBe(0)
      expect(counts.eventWillUnmount || 0).toBe(0)
      expectCountsAtMost(counts, recorded['other-ui'])
    })

    it('remounts nothing and calls no more hooks than recorded when another resource\'s business hours are replaced', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, { ...NOW_OPTIONS, businessHours: true })
      await waitForSettle()
      selectInResource(calendar, isTimeGrid, 'b')
      await waitForSettle()

      const prevB = getInternalResource(calendar, 'b')

      resetCounts(counts)
      calendar.addResource({
        id: 'a',
        title: 'Resource A',
        businessHours: { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '02:00', endTime: '22:00' },
      }, false)
      await waitForSettle()

      expect(getInternalResource(calendar, 'b')).toBe(prevB)
      expect(counts.eventDidMount || 0).toBe(0)
      expect(counts.eventWillUnmount || 0).toBe(0)
      expectCountsAtMost(counts, recorded['other-business-hours'])
    })

    // the all-columns-filtered fallback, entered and left
    // ---------------------------------------------------------------------------------------------

    // every resource's events are on an interior hidden day, so all survive view-wide filtering
    // and none earns a column: the model falls back to plain columns and the participating key
    // set empties. Counts only: the mirror remounts either way, so this can't tell an evicted
    // cache entry from a retained one
    it('calls no more hooks than recorded when leaving and entering the fallback', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, {
        ...NOW_OPTIONS,
        filterResourcesWithEvents: true,
        hiddenDays: [3], // Wednesday
        events: RESOURCE_IDS.map((id) => ({
          title: 'Hidden ' + id,
          start: '2016-12-07T02:00:00',
          end: '2016-12-07T03:00:00',
          resourceId: id,
        })),
      })
      await waitForSettle()

      expect(calendar.el.querySelectorAll('[data-resource-id]')).toHaveLength(0) // the fallback
      selectInResource(calendar, isTimeGrid, 'b')
      await waitForSettle()

      resetCounts(counts)
      const event = calendar.addEvent({ title: 'Thursday', start: '2016-12-08T02:00:00', end: '2016-12-08T03:00:00', resourceId: 'a' })!
      await waitForSettle()

      expect(calendar.el.querySelectorAll('[data-resource-id="a"]').length).toBeGreaterThan(0) // left it
      expectCountsAtMost(counts, recorded['fallback-leave'])

      resetCounts(counts)
      event.remove()
      await waitForSettle()

      expect(calendar.el.querySelectorAll('[data-resource-id]')).toHaveLength(0) // back in it
      expectCountsAtMost(counts, recorded['fallback-enter'])
    })

    // changes to the data
    // ---------------------------------------------------------------------------------------------

    it('calls no more hooks than recorded during a drag', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()

      resetCounts(counts)
      if (isTimeGrid) {
        await new TimeGridModel(calendar.el).dragEvent(
          'a-0',
          { date: DAY_1 + 'T02:00', resourceId: 'a' },
          { date: DAY_1 + 'T06:00', resourceId: 'b' },
        )
      } else {
        await new DayGridModel(calendar.el).dragEvent(
          'a-0',
          { date: DAY_1, resourceId: 'a' },
          { date: '2016-12-05', resourceId: 'b' },
        )
      }

      expect(calendar.getEventById('a-0')!.getResources()[0].id).toBe('b') // the drop happened
      expectCountsAtMost(counts, recorded.drag)
    })

    it('calls no more hooks than recorded when an event is added', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()

      resetCounts(counts)
      calendar.addEvent({ title: 'Added', start: DAY_1 + 'T13:00:00', end: DAY_1 + 'T14:00:00', resourceId: 'b' })
      await waitForSettle()

      expectCountsAtMost(counts, recorded['add-event'])
    })

    it('calls no more hooks than recorded when an unrelated option changes', async () => {
      const counts: CallCounts = {}
      const calendar = initCountingCalendar(counts, NOW_OPTIONS)
      await waitForSettle()

      resetCounts(counts)
      calendar.setOption('dragScroll', true)
      await waitForSettle()

      expectCountsAtMost(counts, recorded['unrelated-option'])
    })
  })
})

// Utils
// -------------------------------------------------------------------------------------------------

// 20 events across the week of DAY_1: two timed a day, a few all-day and multi-day ones
function buildEvents() {
  const events = []

  for (let day = 0; day < 7; day += 1) {
    const dayStr = '2016-12-' + String(4 + day).padStart(2, '0')
    const resourceId0 = RESOURCE_IDS[day % 4]
    const resourceId1 = RESOURCE_IDS[(day + 1) % 4]

    events.push(
      {
        id: resourceId0 + '-' + day,
        title: 'Morning ' + day,
        start: dayStr + 'T02:00:00',
        end: dayStr + 'T03:30:00',
        resourceId: resourceId0,
      },
      {
        id: resourceId1 + '-' + day + '-later',
        title: 'Later ' + day,
        start: dayStr + 'T04:00:00',
        end: dayStr + 'T05:00:00',
        resourceId: resourceId1,
      },
    )

    if (day % 2 === 0) {
      events.push({ title: 'All-day ' + day, start: dayStr, resourceId: RESOURCE_IDS[(day + 2) % 4] })
    }
  }

  events.push(
    { title: 'Multi-day', start: '2016-12-05', end: '2016-12-08', resourceId: 'c' },
    { title: 'Multi-resource', start: '2016-12-06T06:00:00', end: '2016-12-06T07:00:00', resourceIds: ['a', 'd'] },
  )

  return events
}

function buildCountingOptions(counts: CallCounts): CalendarOptions {
  const options: Record<string, () => unknown> = {}

  for (const name of HOOK_NAMES) {
    options[name] = () => {
      counts[name] = (counts[name] || 0) + 1

      if (/Content$/.test(name)) {
        return true // the default content
      }
      if (/Class$/.test(name)) {
        return ''
      }
      return undefined
    }
  }

  return options as CalendarOptions
}

function resetCounts(counts: CallCounts) {
  for (const name in counts) {
    delete counts[name]
  }
}

function expectCountsAtMost(actual: CallCounts, recordedCounts: CallCounts) {
  for (const name of HOOK_NAMES) {
    expect(actual[name] || 0, name + ' (actual: ' + JSON.stringify(actual) + ')')
      .toBeLessThanOrEqual((recordedCounts[name] || 0) * strictModeFactor)
  }
}

function selectInResource(calendar: Calendar, isTimed: boolean, resourceId: string) {
  calendar.select({
    ...(isTimed
      ? { start: '2016-12-05T08:00:00', end: '2016-12-05T10:00:00' }
      : { start: '2016-12-05', end: '2016-12-06', allDay: true }),
    resourceId,
  } as any)
}

function getInternalResource(calendar: Calendar, resourceId: string): any {
  return (calendar.getResourceById(resourceId) as any)._resource
}

function getEventColorsInResource(calendar: Calendar, resourceId: string): string[] {
  const columns = new ResourceColumnsModel(calendar.el)
  const columnEls = [...columns.getDayLaneEls(), ...columns.getDayCellEls()]
    .filter((el) => el.getAttribute('data-resource-id') === resourceId)
  const colors = new Set<string>()

  for (const columnEl of columnEls) {
    for (const eventEl of getEventEls(columnEl)) {
      colors.add(eventEl.style.getPropertyValue('--fc-event-color'))
    }
  }

  return Array.from(colors)
}
