import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import internalClassNames from 'fullcalendar/protected-styles'
import { initCalendar } from '../lib/calendar'
import { DayGridModel } from '../lib/models/day-grid'
import { TimeGridModel } from '../lib/models/time-grid'
import { getEventEls, getEventIdOfEl, isElVisible, queryParts } from '../lib/models/events'
import { getBgEventEls, getCoveredDates } from '../lib/models/event-content'
import { getRectCenter, pointer, touchPointer } from '../lib/pointer'
import { waitForSettle } from '../lib/settle'

/*
Characterization of the day-table slicing pipeline (DayGrid and TimeGrid), recorded from the code
before phase 7b replaced it (planning/phase-7b-day-table-plan.md, section 4.2, "Standard,
view-render/day-table-slicing.ts"). Every assertion is that code's behavior, quirks included; the
rewrite must keep them. Cases main's specs already cover were left out (each section says which).
*/
describe('day-table slicing', () => {
  const baseOptions: CalendarOptions = {
    initialDate: '2024-01-17', // a Wednesday
    now: '2024-01-17T10:00:00',
    scrollTime: '00:00',
    height: 800,
  }

  // 1. hidden days
  // -----------------------------------------------------------------------------------------------

  /*
  Timed events, whose ends nextDayThreshold adjusts. All-day events on hidden days:
  event-render/daygrid.ts, 'renders an event ... over the right days'
  */
  describe('hidden days', () => {
    const hiddenOptions: CalendarOptions = {
      ...baseOptions,
      ...edgeClasses,
      initialView: 'dayGridWeek',
      nextDayThreshold: '09:00',
    }

    describe('with an interior hidden day', () => {
      const options: CalendarOptions = {
        ...hiddenOptions,
        hiddenDays: [4], // Thursday the 18th
      }

      // DaySeriesModel.sliceRange: an endpoint on a hidden day clamps inward, isEnd false
      it('clamps a timed event whose threshold-adjusted end lands on the hidden day', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-16T10:00:00', end: '2024-01-18T10:00:00' }, // 10:00 is past the 09:00 threshold, so the 18th counts
          ],
        })
        await waitForSettle()

        const eventEls = getEventEls(calendar.el)
        expect(eventEls.length).toBe(1)
        expect(getSegEdges(eventEls[0])).toEqual({ isStart: true, isEnd: false })
        expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-16', '2024-01-17'])
      })

      it('keeps isEnd when the threshold-adjusted end stops before the hidden day', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-16T10:00:00', end: '2024-01-18T08:00:00' }, // 08:00 is before the threshold, so the 18th doesn't count
          ],
        })
        await waitForSettle()

        const eventEls = getEventEls(calendar.el)
        expect(eventEls.length).toBe(1)
        expect(getSegEdges(eventEls[0])).toEqual({ isStart: true, isEnd: true })
        expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-16', '2024-01-17'])
      })

      it('clamps a timed event that starts on the hidden day, isStart false', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-18T10:00:00', end: '2024-01-20T10:00:00' },
          ],
        })
        await waitForSettle()

        const eventEls = getEventEls(calendar.el)
        expect(eventEls.length).toBe(1)
        expect(getSegEdges(eventEls[0])).toEqual({ isStart: false, isEnd: true })
        expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-19', '2024-01-20'])
      })

      it('drops a timed event that lives only on the hidden day', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-18T10:00:00', end: '2024-01-18T12:00:00' },
          ],
        })
        await waitForSettle()

        expect(getEventEls(calendar.el).length).toBe(0)
      })
    })

    // hidden weekends are trimmed off the active range, so the clamp is the active-range clip
    describe('with hidden weekends', () => {
      const options: CalendarOptions = {
        ...hiddenOptions,
        weekends: false,
      }

      it('clamps a timed event whose threshold-adjusted end lands on Saturday', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-18T10:00:00', end: '2024-01-20T10:00:00' },
          ],
        })
        await waitForSettle()

        const eventEls = getEventEls(calendar.el)
        expect(eventEls.length).toBe(1)
        expect(getSegEdges(eventEls[0])).toEqual({ isStart: true, isEnd: false })
        expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-18', '2024-01-19'])
      })

      it('clamps a timed event that starts on Sunday, isStart false', async () => {
        const calendar = initCalendar({
          ...options,
          events: [
            { start: '2024-01-14T10:00:00', end: '2024-01-16T10:00:00' },
          ],
        })
        await waitForSettle()

        const eventEls = getEventEls(calendar.el)
        expect(eventEls.length).toBe(1)
        expect(getSegEdges(eventEls[0])).toEqual({ isStart: false, isEnd: true })
        expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-15', '2024-01-16'])
      })
    })
  })

  // 2. list-item multi-day
  // -----------------------------------------------------------------------------------------------

  describe('a multi-day event displayed as a list-item', () => {
    const options: CalendarOptions = {
      ...baseOptions,
      events: [
        { title: 'multi', start: '2024-01-16', end: '2024-01-19', display: 'list-item' },
      ],
    }

    // forceDayIfListItem in DayTableSlicer
    it('occupies one day in dayGridMonth', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'dayGridMonth',
      })
      await waitForSettle()

      const eventEls = new DayGridModel(calendar.el).getEventEls()
      expect(eventEls.length).toBe(1)
      expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-16'])
    })

    // forceDayIfListItem in DaySeriesSlicer
    it('occupies one day in the all-day row of timeGridWeek', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'timeGridWeek',
      })
      await waitForSettle()

      const eventEls = new TimeGridModel(calendar.el).allDay.getEventEls()
      expect(eventEls.length).toBe(1)
      expect(getCoveredDates(eventEls[0])).toEqual(['2024-01-16'])
    })
  })

  // 3. all-day background events in timeGrid
  // -----------------------------------------------------------------------------------------------

  // (a timed event whose source sets display: event-render/background-events.ts)
  describe('an all-day background event in timeGridWeek', () => {
    const options: CalendarOptions = {
      ...baseOptions,
      initialView: 'timeGridWeek',
    }

    // AllDaySplitter sends all-day defs with a def-level background display to both lanes
    it('renders in the all-day row and in the timed columns when the event sets display', async () => {
      const calendar = initCalendar({
        ...options,
        events: [
          { start: '2024-01-16', end: '2024-01-18', display: 'background' },
        ],
      })
      await waitForSettle()

      expect(getAllDayBgEventEls(calendar.el).length).toBe(1)
      expect(getBgEventCountsByLane(calendar.el)).toEqual([0, 0, 1, 1, 0, 0, 0])
    })

    // the lane decision reads def.ui.display, not the compiled UI, so a source-level display
    // keeps the def in the all-day lane only, where the compiled UI then renders it as background
    it('renders in the all-day row only when the event source sets display', async () => {
      const calendar = initCalendar({
        ...options,
        eventSources: [
          {
            display: 'background',
            events: [
              { start: '2024-01-16', end: '2024-01-18' },
            ],
          },
        ],
      })
      await waitForSettle()

      expect(getAllDayBgEventEls(calendar.el).length).toBe(1)
      expect(getBgEventCountsByLane(calendar.el)).toEqual([0, 0, 0, 0, 0, 0, 0])
    })
  })

  // 4. inverse-background
  // -----------------------------------------------------------------------------------------------

  /*
  The order of the complements and their grouping. Their coverage: event-render/background-events.ts,
  'when inverse'
  */
  describe('inverse-background events', () => {
    const inverseOptions: CalendarOptions = {
      ...baseOptions,
      // marks each background element with its group, or its event id when ungrouped
      backgroundEventClass(info) {
        return 'bg-' + (info.event.groupId || info.event.id)
      },
    }

    it('in timeGridWeek, timed, renders one complement across both grouped defs, whole-range complements for defs without an in-range instance, after the plain background', async () => {
      const calendar = initCalendar({
        ...inverseOptions,
        initialView: 'timeGridWeek',
        events: [
          { id: 'a', groupId: 'g', display: 'inverse-background', start: '2024-01-16T10:00:00', end: '2024-01-16T12:00:00' },
          { id: 'b', groupId: 'g', display: 'inverse-background', start: '2024-01-17T14:00:00', end: '2024-01-17T16:00:00' },
          { id: 'n', display: 'background', start: '2024-01-16T02:00:00', end: '2024-01-16T03:00:00' },
          { id: 'd', display: 'inverse-background', start: '2024-03-05T10:00:00', end: '2024-03-05T12:00:00' }, // no in-range instance
          { id: 'e', groupId: 'h', display: 'inverse-background', start: '2024-03-06T10:00:00', end: '2024-03-06T12:00:00' }, // no in-range instance
        ],
      })
      await waitForSettle()

      // per column: the group's complement pieces, then group h's, then d's
      expect(queryParts(calendar.el, 'dayLane').map(getBgMarkers)).toEqual([
        ['bg-g', 'bg-h', 'bg-d'], // Sun
        ['bg-g', 'bg-h', 'bg-d'], // Mon
        ['bg-n', 'bg-g', 'bg-g', 'bg-h', 'bg-d'], // Tue: the plain bg, then 00:00-10:00 and 12:00-24:00
        ['bg-g', 'bg-g', 'bg-h', 'bg-d'], // Wed: 00:00-14:00 and 16:00-24:00
        ['bg-g', 'bg-h', 'bg-d'], // Thu
        ['bg-g', 'bg-h', 'bg-d'], // Fri
        ['bg-g', 'bg-h', 'bg-d'], // Sat
      ])

      // timed defs never reach the all-day lane
      expect(getAllDayBgEventEls(calendar.el).length).toBe(0)
    })

    it('in dayGridMonth, all-day, renders one complement across both grouped defs, whole-range complements for defs without an in-range instance, after the plain background', async () => {
      const calendar = initCalendar({
        ...inverseOptions,
        initialView: 'dayGridMonth',
        events: [
          { id: 'a', groupId: 'g', display: 'inverse-background', start: '2024-01-16' },
          { id: 'b', groupId: 'g', display: 'inverse-background', start: '2024-01-17', end: '2024-01-19' },
          { id: 'n', display: 'background', start: '2023-12-31' },
          { id: 'd', display: 'inverse-background', start: '2024-03-05' }, // no in-range instance
          { id: 'e', groupId: 'h', display: 'inverse-background', start: '2024-03-06' }, // no in-range instance
        ],
      })
      await waitForSettle()

      // per row: fills are grouped by start column, in seg order within a column
      expect(queryParts(calendar.el, 'dayRow').map(getBgMarkers)).toEqual([
        ['bg-n', 'bg-g', 'bg-h', 'bg-d'], // Dec 31 - Jan 6: all start in the first column
        ['bg-g', 'bg-h', 'bg-d'], // Jan 7 - 13
        ['bg-g', 'bg-h', 'bg-d', 'bg-g'], // Jan 14 - 20: Jan 14-15, then Jan 19-20
        ['bg-g', 'bg-h', 'bg-d'], // Jan 21 - 27
        ['bg-g', 'bg-h', 'bg-d'], // Jan 28 - Feb 3
        ['bg-g', 'bg-h', 'bg-d'], // Feb 4 - 10
      ])
    })
  })

  // 5. sort ties
  // -----------------------------------------------------------------------------------------------

  /*
  sliceEventStore iterates instances in store order, and expandRecurring appends recurring
  instances after the plain ones, whichever def came first. sortEventSegs is stable
  */
  describe('sort ties between a single event and a recurring instance', () => {
    const single = { id: 'single', title: 'Tie', start: '2024-01-16T10:00:00', end: '2024-01-16T11:00:00' }
    const recurring = { id: 'rec', title: 'Tie', daysOfWeek: [2], startTime: '10:00', endTime: '11:00' }

    describe.each([
      ['single event first', [single, recurring]],
      ['recurring def first', [recurring, single]],
    ])('%s', (_desc, events) => {
      it('renders the single event first in dayGridMonth', async () => {
        const calendar = initCalendar({
          ...baseOptions,
          initialView: 'dayGridMonth',
          events,
        })
        await waitForSettle()

        const cellEl = new DayGridModel(calendar.el).getDayCell('2024-01-16')
        expect(getEventEls(cellEl).map(getEventIdOfEl)).toEqual(['single', 'rec'])
      })

      it('renders the single event first in timeGridWeek', async () => {
        const calendar = initCalendar({
          ...baseOptions,
          initialView: 'timeGridWeek',
          events,
        })
        await waitForSettle()

        const laneEl = new TimeGridModel(calendar.el).getDayLane('2024-01-16')
        expect(getEventEls(laneEl).map(getEventIdOfEl)).toEqual(['single', 'rec'])
      })
    })
  })

  // 6. event selection across lanes
  // -----------------------------------------------------------------------------------------------

  describe('event selection in timeGridWeek', () => {
    const LONG_PRESS_DELAY = 100
    const options: CalendarOptions = {
      ...baseOptions,
      initialView: 'timeGridWeek',
      editable: true,
      longPressDelay: LONG_PRESS_DELAY,
      events: [
        { id: 'allday', title: 'All-day', start: '2024-01-16' },
        { id: 'timed', title: 'Timed', start: '2024-01-16T10:00:00', end: '2024-01-16T11:00:00' },
      ],
    }

    it('marks the all-day event in the all-day row, then the timed event in its column', async () => {
      const calendar = initCalendar(options)
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      await touchPress(timeGrid.allDay.getEventEls('allday')[0])
      expect(getSelectedEventIds(calendar)).toEqual(['allday'])
      expect(timeGrid.allDay.getEventEls('allday')[0].classList.contains(internalClassNames.internalEventSelected)).toBe(true)

      await touchPress(timeGrid.getEventEls('timed')[0])
      expect(getSelectedEventIds(calendar)).toEqual(['timed'])
      expect(timeGrid.getEventEls('timed')[0].classList.contains(internalClassNames.internalEventSelected)).toBe(true)
    })

    // a mouse interaction clears a touch selection (EventDragging.handleDragStart)
    it('clears the selection on a mouse interaction', async () => {
      const calendar = initCalendar(options)
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      await touchPress(timeGrid.allDay.getEventEls('allday')[0])
      expect(getSelectedEventIds(calendar)).toEqual(['allday'])

      await mousePress(timeGrid.getEventEls('timed')[0])
      expect(getSelectedEventIds(calendar)).toEqual([])
    })

    // a touch long-press with no movement. selects the event (EventDragging.handleDragStart)
    async function touchPress(el: HTMLElement): Promise<void> {
      await touchPointer.press(getRectCenter(el.getBoundingClientRect()), LONG_PRESS_DELAY + 100, async () => {})
      await waitForSettle()
    }
  })

  // 7. now-indicator clipping
  // -----------------------------------------------------------------------------------------------

  /*
  The now indicator is sliced against the civil active range (nextDayThreshold is passed, so
  computeActiveRange doesn't widen it by slotMinTime/slotMaxTime), but the date profile's
  activeRange is already widened by them (adjustActiveRange), so the indicator renders anywhere
  within the slot-extended day. The plan expected "no line" at 01:00 the next civil day; today's
  code renders it, consistent with legacy/nowIndicator.ts.
  Within and past a slotMaxTime past midnight: now-indicator/timegrid.ts, 'when slotMaxTime extends
  past midnight'
  */
  describe('now-indicator clipping in timeGridDay', () => {
    const options: CalendarOptions = {
      ...baseOptions,
      initialView: 'timeGridDay',
      initialDate: '2024-01-16',
      nowIndicator: true,
    }

    it.each([
      ['at activeRange.end - 1s', '2024-01-17T01:59:59', true],
      ['at activeRange.end', '2024-01-17T02:00:00', false],
      ['at activeRange.start', '2024-01-16T00:00:00', true],
      ['before activeRange.start', '2024-01-15T23:59:00', false],
    ])('with slotMaxTime past midnight, %s, renders: %s', async (_desc, now, renders) => {
      const calendar = initCalendar({ ...options, slotMaxTime: '26:00', now })
      await waitForSettle()

      expect(queryParts(calendar.el, 'nowIndicatorLine').length > 0).toBe(renders)
    })

    it.each([
      ['at 23:00 the previous civil day', '2024-01-15T23:00:00', true],
      ['at activeRange.start', '2024-01-15T22:00:00', true],
      ['before activeRange.start', '2024-01-15T21:59:00', false],
      ['at activeRange.end - 1s', '2024-01-16T23:59:59', true],
      ['at activeRange.end', '2024-01-17T00:00:00', false],
    ])('with slotMinTime before midnight, %s, renders: %s', async (_desc, now, renders) => {
      const calendar = initCalendar({ ...options, slotMinTime: '-02:00', now })
      await waitForSettle()

      expect(queryParts(calendar.el, 'nowIndicatorLine').length > 0).toBe(renders)
    })
  })

  // 8. cross-lane drags
  // -----------------------------------------------------------------------------------------------

  /*
  An event's source UI applies in either lane (main's 1aaa96499 and b969d9a25; before them, a mirror
  sliced in the other lane was compiled without it and lost the source color). Only the timed lane
  renders event mirrors for a drag: the all-day row (DayGridRow.getMirrorSegs) renders drag segs as a
  highlight, so the plan's timed-to-all-day mirror isn't observable; the reverse direction is.
  The mirror's DOM color, and where the drops land: event-drag/timegrid.ts, 'from all-day to timed'
  and 'from timed to all-day'
  */
  describe('cross-lane drags of an event from a colored source', () => {
    const options: CalendarOptions = {
      ...baseOptions,
      initialView: 'timeGridWeek',
      editable: true,
      dragScroll: false,
    }

    function buildEventClassRecorder(calls: EventClassCall[]) {
      return (info) => {
        calls.push({
          id: info.event.id,
          isMirror: info.isMirror,
          isDragging: info.isDragging,
          color: info.color,
        })
        return ''
      }
    }

    it('all-day to timed: hides the original in the all-day row and shows a source-colored mirror in the column', async () => {
      const eventClassCalls: EventClassCall[] = []
      const calendar = initCalendar({
        ...options,
        eventSources: [
          {
            color: 'red',
            events: [
              { id: '1', title: 'All-day', start: '2024-01-16' },
            ],
          },
        ],
        eventClass: buildEventClassRecorder(eventClassCalls),
      })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      const originalEl = timeGrid.allDay.getEventEls('1')[0]
      expect(originalEl.style.getPropertyValue('--fc-event-color')).toBe('red')

      const { point } = timeGrid.allDay.pointForEventOnDate('1', '2024-01-16')
      eventClassCalls.length = 0
      await pointer.press(point, async () => {
        await pointer.move(timeGrid.pointForDateTime('2024-01-16T02:00'))
        await waitForSettle()

        // the all-day lane's interaction has affectedInstances and no segs: the original is hidden,
        // nothing else renders there
        const allDayEls = timeGrid.allDay.getEventEls('1')
        expect(allDayEls.length).toBe(1)
        expect(isElVisible(allDayEls[0])).toBe(false)
        expect(timeGrid.allDay.getMirrorEls().length).toBe(0)
        expect(getAllDayHighlightEls(calendar.el).length).toBe(0)
      })
      await waitForSettle()

      // the timed lane's interaction has the segs: a mirror, compiled with the source's UI
      const mirrorCalls = eventClassCalls.filter((call) => call.isMirror)
      expect(mirrorCalls.length).toBeGreaterThan(0)
      // QUIRK: the mirror's isDragging is false: the affected def is all-day, so the timed lane's
      // interaction has segs but empty affectedInstances (AllDaySplitter splits them separately)
      expect(mirrorCalls.every((call) => call.id === '1' && !call.isDragging && call.color === 'red')).toBe(true)

      // the hidden original kept its source color
      expect(eventClassCalls).toContainEqual({ id: '1', isMirror: false, isDragging: true, color: 'red' })
    })

    it('timed to all-day: hides the original in the column and highlights the all-day cell, no mirror', async () => {
      const eventClassCalls: EventClassCall[] = []
      const calendar = initCalendar({
        ...options,
        eventSources: [
          {
            color: 'red',
            events: [
              { id: '1', title: 'Timed', start: '2024-01-16T09:00:00', end: '2024-01-16T10:00:00' },
            ],
          },
        ],
        eventClass: buildEventClassRecorder(eventClassCalls),
      })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      const originalEl = timeGrid.getEventEls('1')[0]
      expect(originalEl.style.getPropertyValue('--fc-event-color')).toBe('red')

      const { point } = timeGrid.pointForEventAt('1', '2024-01-16T09:00')
      eventClassCalls.length = 0
      await pointer.press(point, async () => {
        await pointer.move(timeGrid.allDay.pointForDate('2024-01-16'))
        await waitForSettle()

        // the timed lane's interaction has affectedInstances and no segs
        const timedEls = timeGrid.getEventEls('1')
        expect(timedEls.length).toBe(1)
        expect(isElVisible(timedEls[0])).toBe(false)
        expect(timeGrid.getMirrorEls().length).toBe(0)

        // the all-day lane's interaction has the segs, rendered as a highlight
        expect(timeGrid.allDay.getMirrorEls().length).toBe(0)
        expect(getAllDayHighlightEls(calendar.el).length).toBe(1)
      })
      await waitForSettle()

      // mirrors only rendered while the pointer crossed the timed lane, in the def's own lane
      const mirrorCalls = eventClassCalls.filter((call) => call.isMirror)
      expect(mirrorCalls.length).toBeGreaterThan(0)
      expect(mirrorCalls.every((call) => call.color === 'red')).toBe(true)
      expect(eventClassCalls).toContainEqual({ id: '1', isMirror: false, isDragging: true, color: 'red' })
    })
  })

  // 9. timed background segs in all-day rows
  // -----------------------------------------------------------------------------------------------

  /*
  DayGridRows drops bg segs whose def is timed, after slicing. This includes the complement of a
  timed inverse-background def, which is all-day in shape but keeps the timed def.
  Plain timed background events, in dayGridMonth and in timeGridWeek (not in its all-day row):
  event-render/background-events.ts, 'don't render when timed' and 'cover a time span within a day'
  */
  it('drops the complement of a timed inverse-background event in dayGridMonth', async () => {
    const calendar = initCalendar({
      ...baseOptions,
      initialView: 'dayGridMonth',
      events: [
        { start: '2024-01-17T10:00:00', end: '2024-01-17T12:00:00', display: 'inverse-background' },
        { start: '2024-01-18', display: 'background' }, // the only one that survives
      ],
    })
    await waitForSettle()

    expect(getBgEventEls(calendar.el).map(getCoveredDates)).toEqual([['2024-01-18']])
  })
})

// Utils
// -------------------------------------------------------------------------------------------------

// tags each segment with whether it holds the event's start/end
const edgeClasses: CalendarOptions = {
  eventClass: (data) => [
    data.isStart && 'test-start',
    data.isEnd && 'test-end',
  ].filter(Boolean).join(' '),
}

function getSegEdges(el: HTMLElement): { isStart: boolean, isEnd: boolean } {
  return {
    isStart: el.classList.contains('test-start'),
    isEnd: el.classList.contains('test-end'),
  }
}

function isInDayLane(el: HTMLElement): boolean {
  return Boolean(el.closest('.test-part-dayLane'))
}

// a timeGrid view's all-day row
function getAllDayBgEventEls(root: HTMLElement): HTMLElement[] {
  return getBgEventEls(root).filter((el) => !isInDayLane(el))
}

function getAllDayHighlightEls(root: HTMLElement): HTMLElement[] {
  return queryParts(root, 'highlight').filter((el) => !isInDayLane(el))
}

function getBgEventCountsByLane(root: HTMLElement): number[] {
  return queryParts(root, 'dayLane').map((laneEl) => getBgEventEls(laneEl).length)
}

function getBgMarkers(containerEl: HTMLElement): string[] {
  return getBgEventEls(containerEl).map((el) => {
    const marker = Array.from(el.classList).find((className) => className.startsWith('bg-'))
    return marker || '(none)'
  })
}

function getSelectedEventIds(calendar: Calendar): string[] {
  return Array.from(calendar.el.querySelectorAll<HTMLElement>('.' + internalClassNames.internalEventSelected))
    .map(getEventIdOfEl)
}

// a short mouse drag. clears a touch selection
async function mousePress(el: HTMLElement): Promise<void> {
  const point = getRectCenter(el.getBoundingClientRect())
  await pointer.press(point, async () => {
    await pointer.move({ x: point.x, y: point.y + 5 })
    await waitForSettle()
  })
  await waitForSettle()
}

interface EventClassCall {
  id: string
  isMirror: boolean
  isDragging: boolean
  color: string | undefined
}
