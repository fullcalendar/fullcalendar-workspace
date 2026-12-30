import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { Calendar, CalendarOptions } from 'fullcalendar'
import { Draggable } from 'fullcalendar/interaction'
import { getElEventRange } from 'fullcalendar/protected-api'
import { createCalendarElement, initCalendar } from '@fullcalendar-tests/standard/src/lib/calendar'
import { createExternalEl } from '@fullcalendar-tests/standard/src/lib/external'
import { DayGridModel } from '@fullcalendar-tests/standard/src/lib/models/day-grid'
import { getEventEls, getMirrorEls, queryParts } from '@fullcalendar-tests/standard/src/lib/models/events'
import { TimeGridModel } from '@fullcalendar-tests/standard/src/lib/models/time-grid'
import { getRectCenter, pointer, Point, touchPointer } from '@fullcalendar-tests/standard/src/lib/pointer'
import { waitForSettle } from '@fullcalendar-tests/standard/src/lib/settle'
import { getTimelineResourceIds, ResourceColumnsModel } from '../lib/models/resource-columns'

/*
Behavior locks for the day-table pipeline (planning/phase-7b-day-table-plan.md §1.3, §4.2): how the
resource day views split events, business hours, selections and interactions by resource, and join
them back into columns. Written against the split/slice/join pipeline before its replacement, so
every expectation is that pipeline's behavior, quirks included (commented as such).
*/

const DAY_1 = '2016-12-04' // Sunday
const DAY_2 = '2016-12-05' // Monday
const DAY_3 = '2016-12-06' // Tuesday
const DAY_4 = '2016-12-07' // Wednesday

type Family = 'timeGrid' | 'dayGrid'

describe('resource column slicing', () => {
  const options: CalendarOptions = {
    initialDate: DAY_1,
    now: DAY_1,
    scrollTime: '00:00',
    dragScroll: false,
    resources: [
      { id: 'a', title: 'Resource A' },
      { id: 'b', title: 'Resource B' },
    ],
    views: {
      resourceTimeGridThreeDay: { type: 'resourceTimeGrid', duration: { days: 3 } },
      resourceDayGridThreeDay: { type: 'resourceDayGrid', duration: { days: 3 } },
    },
    // marks each segment's isStart/isEnd, for expectSegFlags
    eventClass: (info) => (info.isStart ? 'seg-start ' : '') + (info.isEnd ? 'seg-end' : ''),
  }

  describe.each([
    ['resources above dates', false],
    ['dates above resources', true],
  ])('with %s', (_desc, datesAboveResources) => {
    describe.each<[string, Family]>([
      ['in resource timeGrid', 'timeGrid'],
      ['in resource dayGrid', 'dayGrid'],
    ])('%s', (_desc2, family) => {
      const isTimeGrid = family === 'timeGrid'
      const familyOptions: CalendarOptions = {
        ...options,
        datesAboveResources,
        initialView: isTimeGrid ? 'resourceTimeGridThreeDay' : 'resourceDayGridThreeDay',
      }

      // 1. foreground events with no resource
      // -------------------------------------------------------------------------------------------

      // QUIRK: with no resources at all, the view's columns are inert placeholders and even
      // resourceless foreground events render nowhere, while background events still do
      it('renders no foreground event at all in a resourceless view', () => {
        const calendar = initCalendar({
          ...familyOptions,
          resources: [],
          events: [
            buildEvent({ id: 'none', date: DAY_2 }),
            buildEvent({ id: 'bg', date: DAY_2, display: 'background', allDay: true }),
          ],
        })

        expect(getHeaderResourceIds(calendar)).toEqual([])
        expect(getEventEls(calendar.el)).toHaveLength(0)
        expect(getBgEventEls(calendar.el)).toHaveLength(isTimeGrid ? 2 : 1) // all-day cell and lane
        expect(calendar.el.querySelectorAll(':is([role=cell], [role=gridcell])[aria-disabled]').length).toBeGreaterThan(0)
      })

      // 3. business hours
      // -------------------------------------------------------------------------------------------

      it('gives a resource its own business hours and the others the calendar\'s', () => {
        const calendar = initCalendar({
          ...familyOptions,
          businessHours: true, // Mon-Fri 9-5
          resources: [
            { id: 'a', title: 'Resource A' },
            { id: 'b', title: 'Resource B', businessHours: { daysOfWeek: [0], startTime: '00:00', endTime: '24:00' } },
          ],
        })

        // a: the calendar's. Sunday is non-business, weekdays partly (timeGrid) or not at all (dayGrid)
        expect(countNonBusinessInColumn(calendar, family, 'a', DAY_1)).toBe(1)
        expect(countNonBusinessInColumn(calendar, family, 'a', DAY_2)).toBe(isTimeGrid ? 2 : 0)
        // b: its own. Sunday is business, weekdays aren't. In dayGrid with resources above dates
        // the Mon-Tue fill is one span, attached to Monday's cell
        expect(countNonBusinessInColumn(calendar, family, 'b', DAY_1)).toBe(0)
        expect(countNonBusinessInColumn(calendar, family, 'b', DAY_2)).toBe(1)
        expect(countNonBusinessInColumn(calendar, family, 'b', DAY_3)).toBe((isTimeGrid || datesAboveResources) ? 1 : 0)
      })

      it('renders a resource\'s business hours even when the calendar has none', () => {
        const calendar = initCalendar({
          ...familyOptions,
          businessHours: false,
          resources: [
            { id: 'a', title: 'Resource A' },
            { id: 'b', title: 'Resource B', businessHours: { daysOfWeek: [0], startTime: '00:00', endTime: '24:00' } },
          ],
        })

        expect(countNonBusinessInColumn(calendar, family, 'a', DAY_1)).toBe(0)
        expect(countNonBusinessInColumn(calendar, family, 'a', DAY_2)).toBe(0)
        expect(countNonBusinessInColumn(calendar, family, 'b', DAY_1)).toBe(0)
        expect(countNonBusinessInColumn(calendar, family, 'b', DAY_2)).toBe(1)
      })

      if (isTimeGrid) {
        it('renders business hours in both the all-day row and the columns', () => {
          const calendar = initCalendar({
            ...familyOptions,
            businessHours: true, // Mon-Fri 9-5
          })

          // Sunday is non-business in the all-day cell and as a whole-day lane fill
          expect(getNonBusinessEls(getDayCellEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
          expect(getNonBusinessEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
          // Monday is business all-day, and partly in the lane
          expect(getNonBusinessEls(getDayCellEl(calendar, 'a', DAY_2)!)).toHaveLength(0)
          expect(getNonBusinessEls(getLaneEl(calendar, 'a', DAY_2)!)).toHaveLength(2)
        })
      }

      // 4. date selection
      // -------------------------------------------------------------------------------------------

      it('highlights every resource column for a selection with no resource', () => {
        const calendar = initCalendar({ ...familyOptions, selectable: true })

        calendar.select(buildSelection(isTimeGrid, DAY_1, DAY_2))

        expect(countHighlightsInColumn(calendar, family, 'a', DAY_1)).toBe(1)
        expect(countHighlightsInColumn(calendar, family, 'b', DAY_1)).toBe(1)
        expect(countHighlightsInColumn(calendar, family, 'a', DAY_2)).toBe(0)
        expect(countHighlightsInColumn(calendar, family, 'b', DAY_2)).toBe(0)
      })

      it('highlights only the resource\'s columns for a selection with a resource', () => {
        const calendar = initCalendar({ ...familyOptions, selectable: true })

        calendar.select({ ...buildSelection(isTimeGrid, DAY_1, DAY_2), resourceId: 'b' } as any)

        expect(countHighlightsInColumn(calendar, family, 'a', DAY_1)).toBe(0)
        expect(countHighlightsInColumn(calendar, family, 'b', DAY_1)).toBe(1)
      })

      // 7. a multi-resource, multi-day event, per ordering
      // -------------------------------------------------------------------------------------------

      if (!isTimeGrid) {
        it('spans a multi-resource event per resource, broken per date only with dates above resources', () => {
          const calendar = initCalendar({
            ...familyOptions,
            initialView: 'resourceDayGridWeek',
            events: [
              { title: 'multi', start: DAY_2, end: '2016-12-08', resourceIds: ['a', 'b'] }, // Mon-Wed
            ],
          })
          const eventEls = getEventEls(calendar.el)

          if (datesAboveResources) {
            // one seg per (date, resource)
            expect(eventEls).toHaveLength(6)
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'a', DAY_2)!)[0], true, false)
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'a', DAY_3)!)[0], false, false)
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'a', DAY_4)!)[0], false, true)
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'b', DAY_2)!)[0], true, false)
          } else {
            // one continuous span per resource
            expect(eventEls).toHaveLength(2)
            for (const resourceId of ['a', 'b']) {
              const eventEl = getEventEls(getDayCellEl(calendar, resourceId, DAY_2)!)[0]

              expectSegFlags(eventEl, true, true)
              expectElSpansCells(eventEl, getDayCellEl(calendar, resourceId, DAY_2)!, getDayCellEl(calendar, resourceId, DAY_4)!)
            }
          }
        })

        it('clamps a multi-resource event around an interior hidden day', () => {
          const calendar = initCalendar({
            ...familyOptions,
            initialView: 'resourceDayGridWeek',
            hiddenDays: [2], // Tuesday, inside the event
            events: [
              { title: 'multi', start: DAY_2, end: '2016-12-08', resourceIds: ['a', 'b'] }, // Mon-Wed
            ],
          })
          const eventEls = getEventEls(calendar.el)

          expect(getDayCellEl(calendar, 'a', DAY_3)).toBe(null)

          if (datesAboveResources) {
            expect(eventEls).toHaveLength(4) // Mon and Wed, per resource
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'a', DAY_2)!)[0], true, false)
            expectSegFlags(getEventEls(getDayCellEl(calendar, 'a', DAY_4)!)[0], false, true)
          } else {
            expect(eventEls).toHaveLength(2) // Mon-Wed, now adjacent, per resource
            for (const resourceId of ['a', 'b']) {
              const eventEl = getEventEls(getDayCellEl(calendar, resourceId, DAY_2)!)[0]

              expectSegFlags(eventEl, true, true)
              expectElSpansCells(eventEl, getDayCellEl(calendar, resourceId, DAY_2)!, getDayCellEl(calendar, resourceId, DAY_4)!)
            }
          }
        })

        // 8. a column missing in the middle of a span (per-date filtering)
        it('breaks a resource\'s selection at a date it has no column for', () => {
          const calendar = initCalendar({
            ...familyOptions,
            filterResourcesWithEvents: true,
            selectable: true,
            events: [
              { title: 'a1', start: DAY_1, resourceId: 'a' },
              { title: 'b2', start: DAY_2, resourceId: 'b' }, // day 2 exists, but not for a
              { title: 'a3', start: DAY_3, resourceId: 'a' },
            ],
          })

          expect(getDayCellEl(calendar, 'a', DAY_2)).toBe(null)

          calendar.select({ start: DAY_1, end: DAY_4, allDay: true, resourceId: 'a' } as any)

          const highlightEls = queryParts(calendar.el, 'highlight')

          expect(highlightEls).toHaveLength(2) // two pieces, not one span
          expect(countHighlightsInColumn(calendar, family, 'a', DAY_1)).toBe(1)
          expect(countHighlightsInColumn(calendar, family, 'a', DAY_3)).toBe(1)
          expect(countHighlightsInColumn(calendar, family, 'b', DAY_2)).toBe(0)
          for (const highlightEl of highlightEls) {
            expectElWithinEl(highlightEl, highlightEl.closest('[role=cell], [role=gridcell]') as HTMLElement)
          }
        })

        // 9. multi-row
        it('renders an event across a week boundary in both rows, under its resource', () => {
          const calendar = initCalendar({
            ...familyOptions,
            initialView: 'resourceDayGridMonth',
            events: [
              { title: 'crossing', start: '2016-12-09', end: '2016-12-13', resourceId: 'a' }, // Fri-Mon
            ],
          })
          const eventEls = getEventEls(calendar.el)
          // one seg per row, or per (row, date) with dates above resources (each date is a group)
          const expectedCnt = datesAboveResources ? 4 : 2

          expect(eventEls).toHaveLength(expectedCnt)
          for (const eventEl of eventEls) {
            expect(eventEl.closest('[data-resource-id]')!.getAttribute('data-resource-id')).toBe('a')
          }
          expectSegFlags(eventEls[0], true, false)
          expectSegFlags(eventEls[expectedCnt - 1], false, true)
          for (const eventEl of eventEls.slice(1, -1)) {
            expectSegFlags(eventEl, false, false)
          }
          expect(getEventEls(getDayCellEl(calendar, 'a', '2016-12-09')!)).toHaveLength(1)
          expect(getEventEls(getDayCellEl(calendar, 'a', '2016-12-11')!)).toHaveLength(1)
        })
      }

      // 11. participation vs columns
      // -------------------------------------------------------------------------------------------

      describe('with per-date filtering', () => {
        const filterOptions: CalendarOptions = {
          ...familyOptions,
          filterResourcesWithEvents: true,
          initialView: isTimeGrid ? 'resourceTimeGridWeek' : 'resourceDayGridWeek',
        }

        // (a) b survives view-wide filtering (its event is inside the active range) but earns no
        // column (its only event is on a hidden day), so it owns nothing in the header or the body
        it('gives a resource with events only on a hidden day no column, nothing to select, no business hours', async () => {
          const calendar = initCalendar({
            ...filterOptions,
            selectable: true,
            hiddenDays: [1], // Monday
            businessHours: false,
            resources: [
              { id: 'a', title: 'Resource A' },
              { id: 'b', title: 'Resource B', businessHours: { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '02:00', endTime: '22:00' } },
            ],
            events: [
              buildEvent({ date: DAY_1, resourceId: 'a' }),
              buildEvent({ date: DAY_2, resourceId: 'b' }), // hidden
              buildEvent({ date: DAY_2, resourceId: 'b', display: 'background', allDay: true }), // hidden too
            ],
          })

          await expectSurvivesViewWideFiltering(calendar, ['a', 'b'])
          expect(getHeaderResourceIds(calendar)).toEqual(['a'])
          expect(calendar.el.querySelectorAll('[data-resource-id="b"]')).toHaveLength(0)
          expect(getNonBusinessEls(calendar.el)).toHaveLength(0)
          expect(getBgEventEls(calendar.el)).toHaveLength(0)

          calendar.select({ ...buildSelection(isTimeGrid, DAY_1, DAY_2), resourceId: 'b' } as any)

          expect(queryParts(calendar.el, 'highlight')).toHaveLength(0)
        })

        // (b) every resource survives view-wide filtering, none earns a column: the model falls
        // back to plain day columns and nothing participates anymore (not even for a selection
        // or a resource's business hours). This is the all-columns-filtered fallback, not the
        // no-resources branch: the hidden day is interior, so the events stay inside the active
        // range (hidden weekends would be trimmed off the range and fail view-wide filtering)
        it('falls back to plain columns, with no resource participating, when every column would be a placeholder', async () => {
          const calendar = initCalendar({
            ...filterOptions,
            selectable: true,
            hiddenDays: [3], // Wednesday
            businessHours: false,
            resources: [
              { id: 'a', title: 'Resource A', businessHours: { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '02:00', endTime: '22:00' } },
              { id: 'b', title: 'Resource B', businessHours: { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '02:00', endTime: '22:00' } },
            ],
            events: [
              buildEvent({ date: DAY_4, resourceId: 'a' }), // hidden
              buildEvent({ date: DAY_4, resourceId: 'b' }), // hidden
            ],
          })

          await expectSurvivesViewWideFiltering(calendar, ['a', 'b'])
          expect(getHeaderResourceIds(calendar)).toEqual([])
          expect(new ResourceColumnsModel(calendar.el).getHeaderCellInfoByRow()).toHaveLength(1) // the plain date row
          expect(calendar.el.querySelectorAll('[data-resource-id]')).toHaveLength(0)
          expect(calendar.el.querySelectorAll(':is([role=cell], [role=gridcell])[aria-disabled]').length).toBeGreaterThan(0)
          expect(getNonBusinessEls(calendar.el)).toHaveLength(0) // no resource business hours

          calendar.select({ ...buildSelection(isTimeGrid, DAY_1, DAY_2), resourceId: 'b' } as any)

          expect(queryParts(calendar.el, 'highlight')).toHaveLength(0)
        })

        it('keeps the calendar\'s business hours in the fallback', () => {
          const calendar = initCalendar({
            ...filterOptions,
            hiddenDays: [3], // Wednesday
            businessHours: true,
            events: [
              buildEvent({ date: DAY_4, resourceId: 'a' }), // hidden
              buildEvent({ date: DAY_4, resourceId: 'b' }), // hidden
            ],
          })

          expect(getHeaderResourceIds(calendar)).toEqual([])
          expect(getNonBusinessEls(calendar.el).length).toBeGreaterThan(0)
        })
      })
    })
  })

  // 4. one-day cross-resource selection
  // -----------------------------------------------------------------------------------------------

  // QUIRK: a one-day view allows a selection across resource columns, and reports the resource of
  // the hit where the drag started (isHitComboAllowed's allowAcrossResources is "one date column").
  // That a multi-day view disallows it is covered by date-select/resource-columns.ts
  describe('in a one-day resource timeGrid', () => {
    const dayOptions: CalendarOptions = { ...options, initialView: 'resourceTimeGridDay', selectable: true }

    it('allows a timed selection across resources, reporting the first resource', async () => {
      const select = vi.fn()
      const calendar = initCalendar({ ...dayOptions, select })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      await timeGrid.selectRange({ date: DAY_1 + 'T02:00', resourceId: 'a' }, { date: DAY_1 + 'T04:00', resourceId: 'b' })

      expect(select).toHaveBeenCalledTimes(1)
      const info = select.mock.calls[0][0]
      expect(info.resource.id).toBe('a')
      expect(info.startStr).toBe(DAY_1 + 'T02:00:00Z')
      expect(info.endStr).toBe(DAY_1 + 'T04:00:00Z')

      // reverse: the drag starts in b
      await timeGrid.selectRange(
        { date: DAY_1 + 'T02:00', resourceId: 'a' },
        { date: DAY_1 + 'T04:00', resourceId: 'b' },
        { fromEnd: true },
      )

      expect(select).toHaveBeenCalledTimes(2)
      expect(select.mock.calls[1][0].resource.id).toBe('b')
    })

    it('allows an all-day selection across resources, reporting the first resource', async () => {
      const select = vi.fn()
      const calendar = initCalendar({ ...dayOptions, select })
      await waitForSettle()

      await new TimeGridModel(calendar.el).allDay.selectDates({ date: DAY_1, resourceId: 'a' }, { date: DAY_1, resourceId: 'b' })

      expect(select).toHaveBeenCalledTimes(1)
      expect(select.mock.calls[0][0].allDay).toBe(true)
      expect(select.mock.calls[0][0].resource.id).toBe('a')
    })
  })

  // 5. drag mirrors
  // -----------------------------------------------------------------------------------------------

  describe('mirrors mid-drag', () => {
    const dragOptions: CalendarOptions = {
      ...options,
      editable: true,
      initialView: 'resourceTimeGridThreeDay',
      resources: [
        { id: 'a', title: 'Resource A' },
        { id: 'b', title: 'Resource B' },
        { id: 'c', title: 'Resource C' },
      ],
    }

    describe.each([
      ['resources above dates', false],
      ['dates above resources', true],
    ])('with %s', (_desc, datesAboveResources) => {
      it.each<'ltr' | 'rtl'>(['ltr', 'rtl'])('shows a single-resource event\'s mirror in the target column only (%s)', async (direction) => {
        const calendar = initCalendar({
          ...dragOptions,
          datesAboveResources,
          direction,
          events: [buildEvent({ id: 'single', date: DAY_1, resourceId: 'a' })],
        })
        await waitForSettle()
        const timeGrid = new TimeGridModel(calendar.el)

        await dragTimedEvent(timeGrid, 'single', { date: DAY_1 + 'T02:00', resourceId: 'a' }, { date: DAY_1 + 'T04:00', resourceId: 'b' }, () => {
          expect(getMirrorEls(calendar.el)).toHaveLength(1)
          expect(getMirrorEls(getLaneEl(calendar, 'b', DAY_1)!)).toHaveLength(1)
          expect(getMirrorEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(0)
        })
      })

      it('moves only the dragged copy of a multi-resource event, keeping its other copies\' mirrors', async () => {
        const calendar = initCalendar({
          ...dragOptions,
          datesAboveResources,
          events: [buildEvent({ id: 'multi', date: DAY_1, resourceIds: ['a', 'c'] })],
        })
        await waitForSettle()
        const timeGrid = new TimeGridModel(calendar.el)

        await dragTimedEvent(timeGrid, 'multi', { date: DAY_1 + 'T02:00', resourceId: 'a' }, { date: DAY_1 + 'T04:00', resourceId: 'b' }, () => {
          // [a, c] becomes [c, b] during the drag: mirrors in c (shifted) and b, none in a
          expect(getMirrorEls(calendar.el)).toHaveLength(2)
          expect(getMirrorEls(getLaneEl(calendar, 'b', DAY_1)!)).toHaveLength(1)
          expect(getMirrorEls(getLaneEl(calendar, 'c', DAY_1)!)).toHaveLength(1)
          expect(getMirrorEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(0)
        })
      })

      it('shows an external element\'s mirror in the target column only', async () => {
        const externalEl = createExternalEl()
        const draggable = new Draggable(externalEl, { eventData: { title: 'external' } })
        onTestFinished(() => draggable.destroy())

        const calendar = initCalendar({ ...dragOptions, datesAboveResources, droppable: true })
        await waitForSettle()
        const timeGrid = new TimeGridModel(calendar.el)

        externalEl.scrollIntoView({ block: 'nearest' })
        await pointer.press(getRectCenter(externalEl.getBoundingClientRect()), async () => {
          await pointer.move(timeGrid.pointForDateTime({ date: DAY_1 + 'T04:00', resourceId: 'b' }))
          await waitForSettle()

          expect(getMirrorEls(calendar.el)).toHaveLength(1)
          expect(getMirrorEls(getLaneEl(calendar, 'b', DAY_1)!)).toHaveLength(1)
        })
        await waitForSettle()
      })

      // dayGrid shows a dragged event as a cell highlight, not a mirror (a mirror only for resizes)
      it('highlights the target dayGrid cell only', async () => {
        const calendar = initCalendar({
          ...dragOptions,
          datesAboveResources,
          initialView: 'resourceDayGridThreeDay',
          events: [{ id: 'single', title: 'single', start: DAY_1, resourceId: 'a' }],
        })
        await waitForSettle()
        const dayGrid = new DayGridModel(calendar.el)
        const { point } = dayGrid.pointForEventOnDate('single', { date: DAY_1, resourceId: 'a' })

        await pointer.press(point, async () => {
          await pointer.move(dayGrid.pointForDate({ date: DAY_2, resourceId: 'b' }))
          await waitForSettle()

          expect(getMirrorEls(calendar.el)).toHaveLength(0)
          expect(queryParts(calendar.el, 'highlight')).toHaveLength(1)
          expect(queryParts(getDayCellEl(calendar, 'b', DAY_2)!, 'highlight')).toHaveLength(1)
        })
        await waitForSettle()
      })
    })

    // 12. a grouped drag mixing a resource event and a resourceless one
    // ---------------------------------------------------------------------------------------------

    // The resourceless partner's mirror expands into every resource column (never a placeholder)
    // while its original copies render nowhere (rule 1). Its exclusion from the joined
    // affectedInstances is state-only and can't be observed here (see the plan's state-level lock)
    describe('of a grouped pair', () => {
      const pairOptions: CalendarOptions = {
        ...dragOptions,
        resources: [
          { id: 'a', title: 'Resource A' },
          { id: 'b', title: 'Resource B' },
        ],
        events: [
          { id: 'A', title: 'A', start: DAY_1 + 'T02:00:00', end: DAY_1 + 'T03:00:00', resourceId: 'a', groupId: 'g' },
          { id: 'B', title: 'B', start: DAY_1 + 'T05:00:00', end: DAY_1 + 'T06:00:00', groupId: 'g' },
        ],
      }

      it('mirrors the resourceless partner in every resource column when dragging', async () => {
        const calendar = initCalendar(pairOptions)
        await waitForSettle()
        const timeGrid = new TimeGridModel(calendar.el)

        expect(getEventEls(calendar.el, 'B')).toHaveLength(0) // rule 1

        await dragTimedEvent(timeGrid, 'A', { date: DAY_1 + 'T02:00', resourceId: 'a' }, { date: DAY_1 + 'T04:00', resourceId: 'b' }, () => {
          expect(getEventMirrorEls(calendar.el, 'A')).toHaveLength(1)
          expect(getEventMirrorEls(getLaneEl(calendar, 'b', DAY_1)!, 'A')).toHaveLength(1)
          expect(getEventMirrorEls(calendar.el, 'B')).toHaveLength(2)
          expect(getEventMirrorEls(getLaneEl(calendar, 'a', DAY_1)!, 'B')).toHaveLength(1)
          expect(getEventMirrorEls(getLaneEl(calendar, 'b', DAY_1)!, 'B')).toHaveLength(1)
        })
      })

      it('mirrors the resourceless partner in every resource column when resizing', async () => {
        const calendar = initCalendar(pairOptions)
        await waitForSettle()

        await new TimeGridModel(calendar.el).resizeEvent(
          'A',
          'end',
          { date: DAY_1 + 'T03:00', resourceId: 'a' },
          { date: DAY_1 + 'T04:00', resourceId: 'a' },
          async () => {
            expect(getEventMirrorEls(calendar.el, 'A')).toHaveLength(1)
            expect(getEventMirrorEls(getLaneEl(calendar, 'a', DAY_1)!, 'A')).toHaveLength(1)
            expect(getEventMirrorEls(calendar.el, 'B')).toHaveLength(2)
            expect(getEventMirrorEls(getLaneEl(calendar, 'a', DAY_1)!, 'B')).toHaveLength(1)
            expect(getEventMirrorEls(getLaneEl(calendar, 'b', DAY_1)!, 'B')).toHaveLength(1)
          },
        )
      })
    })
  })

  // 12, continued. where the resourceless partner's mirror doesn't go
  // -----------------------------------------------------------------------------------------------

  describe('mirrors mid-drag of a grouped pair, the resourceless partner', () => {
    const pairOptions: CalendarOptions = {
      ...options,
      editable: true,
      initialView: 'resourceTimeGridThreeDay',
    }

    // a lane's interaction needs a resource's part to render: dragging the all-day partner leaves
    // the timed lane with only the resourceless one
    it('renders no mirror in a lane where no resource event is dragged', async () => {
      const calendar = initCalendar({
        ...pairOptions,
        events: [
          { id: 'A', title: 'A', start: DAY_1, resourceId: 'a', groupId: 'g' },
          { id: 'B', title: 'B', start: DAY_1 + 'T05:00:00', end: DAY_1 + 'T06:00:00', groupId: 'g' },
        ],
      })
      await waitForSettle()
      const allDay = new TimeGridModel(calendar.el).allDay
      const { point } = allDay.pointForEventOnDate('A', { date: DAY_1, resourceId: 'a' })

      await pointer.press(point, async () => {
        await pointer.move(allDay.pointForDate({ date: DAY_2, resourceId: 'b' }))
        await waitForSettle()

        expect(queryParts(getDayCellEl(calendar, 'b', DAY_2)!, 'highlight'), 'the drag is over the all-day cell').toHaveLength(1)
        expect(getEventMirrorEls(calendar.el, 'B')).toHaveLength(0)
      })
      await waitForSettle()
    })

    // per-date filtering leaves DAY_2 to a placeholder (dates above resources: a date no resource
    // keeps has one): the partner's mirror there goes nowhere
    it('renders no mirror in a placeholder column', async () => {
      const calendar = initCalendar({
        ...pairOptions,
        filterResourcesWithEvents: true,
        datesAboveResources: true,
        events: [
          { id: 'A', title: 'A', start: DAY_1 + 'T02:00:00', end: DAY_1 + 'T03:00:00', resourceId: 'a', groupId: 'g' },
          { id: 'C', title: 'C', start: DAY_1 + 'T08:00:00', end: DAY_1 + 'T09:00:00', resourceId: 'b' },
          { id: 'B', title: 'B', start: DAY_2 + 'T05:00:00', end: DAY_2 + 'T06:00:00', groupId: 'g' },
        ],
      })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      expect(getLaneEl(calendar, null, DAY_2), 'DAY_2 is a placeholder').toBeTruthy()

      await dragTimedEvent(timeGrid, 'A', { date: DAY_1 + 'T02:00', resourceId: 'a' }, { date: DAY_1 + 'T04:00', resourceId: 'b' }, () => {
        expect(getEventMirrorEls(getLaneEl(calendar, 'b', DAY_1)!, 'A')).toHaveLength(1)
        expect(getEventMirrorEls(calendar.el, 'B')).toHaveLength(0)
      })
    })
  })

  // 7, continued. each date is a group of its own, even when only one resource is under it: that
  // resource's columns are adjacent, yet a span breaks at every date
  // -----------------------------------------------------------------------------------------------

  describe('with dates above a single resource', () => {
    it.each([
      ['in resource dayGrid', 'resourceDayGridThreeDay'],
      ['in resource timeGrid', 'resourceTimeGridThreeDay'],
    ])('renders a multi-day event as one seg per date, %s', (_desc, initialView) => {
      const calendar = initCalendar({
        ...options,
        initialView,
        datesAboveResources: true,
        resources: [{ id: 'a', title: 'Resource A' }],
        events: [
          { title: 'span', start: DAY_1, end: DAY_4, resourceId: 'a' }, // three days
        ],
      })
      const eventEls = getEventEls(calendar.el)

      expect(eventEls).toHaveLength(3)
      expectSegFlags(eventEls[0], true, false)
      expectSegFlags(eventEls[1], false, false)
      expectSegFlags(eventEls[2], false, true)
    })
  })

  // 6. event selection is instance-wide
  // -----------------------------------------------------------------------------------------------

  describe('event selection', () => {
    it('marks every copy of a multi-resource event selected, and keeps them across a re-render', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'resourceTimeGridDay',
        editable: true,
        longPressDelay: 100,
        events: [buildEvent({ id: 'multi', date: DAY_1, resourceIds: ['a', 'b'] })],
        eventClass: (info) => (info.isSelected ? 'is-selected' : ''),
      })
      await waitForSettle()
      const timeGrid = new TimeGridModel(calendar.el)

      expect(getEventEls(calendar.el, 'multi')).toHaveLength(2)
      expect(calendar.el.querySelectorAll('.is-selected')).toHaveLength(0)

      // a touch press selects an event
      const { point } = timeGrid.pointForEventAt('multi', { date: DAY_1 + 'T02:00', resourceId: 'a' })
      await touchPointer.press(point, 200, async () => {})
      await waitForSettle()

      expect(getSelectedEventEls(calendar, 'multi')).toHaveLength(2)

      calendar.render()
      await waitForSettle()

      expect(getSelectedEventEls(calendar, 'multi')).toHaveLength(2)
    })
  })

  // 10. sort ties follow instance order
  // -----------------------------------------------------------------------------------------------

  // same start, duration, allDay and title: eventOrder can't decide, so the store's instance order
  // does. A single event's instance exists from parsing, a recurring def's instances are appended
  // by expansion, so the single event comes first even when its def is listed second
  describe('sort ties', () => {
    it('render a single event before a recurring one in resource timeGrid', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'resourceTimeGridDay',
        events: [
          { id: 'recurring', title: 'X', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '02:00', endTime: '03:00', resourceId: 'a' },
          { id: 'single', title: 'X', start: DAY_1 + 'T02:00:00', end: DAY_1 + 'T03:00:00', resourceId: 'a' },
        ],
      })
      await waitForSettle()

      expect(getEventIds(getLaneEl(calendar, 'a', DAY_1)!)).toEqual(['single', 'recurring'])
    })

    it('render a single event before a recurring one in resource dayGrid', async () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'resourceDayGridDay',
        events: [
          { id: 'recurring', title: 'X', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], resourceId: 'a' },
          { id: 'single', title: 'X', start: DAY_1, resourceId: 'a' },
        ],
      })
      await waitForSettle()

      expect(getEventIds(getDayCellEl(calendar, 'a', DAY_1)!)).toEqual(['single', 'recurring'])
    })
  })

  // 13. source styles during cross-calendar drags
  // -----------------------------------------------------------------------------------------------

  // An event's source UI is looked up from the calendar rendering it. Another calendar doesn't
  // have the source, so the mirror there is compiled without it and loses the source's color.
  // (Within one calendar, a mirror in another resource or lane keeps the source's UI: see
  // event-drag/resource-timegrid.ts)
  describe('source styles', () => {
    it('are lost by a mirror in another calendar', async () => {
      const sourceEl = createCalendarElement()
      const targetEl = createCalendarElement()
      for (const el of [sourceEl, targetEl]) {
        el.style.width = '50%'
        el.style.cssFloat = 'left'
      }

      const calendarOptions: CalendarOptions = { ...options, initialView: 'resourceTimeGridDay', editable: true }
      const sourceCalendar = initCalendar({
        ...calendarOptions,
        eventSources: [{
          color: 'red',
          events: [buildEvent({ id: 'sourced', date: DAY_1, resourceId: 'a' })],
        }],
      }, sourceEl)
      const targetCalendar = initCalendar({ ...calendarOptions, droppable: true }, targetEl)
      await waitForSettle()

      const sourceTimeGrid = new TimeGridModel(sourceCalendar.el)
      const targetTimeGrid = new TimeGridModel(targetCalendar.el)
      const { point, eventEl } = sourceTimeGrid.pointForEventAt('sourced', { date: DAY_1 + 'T02:00', resourceId: 'a' })

      expect(getEventColor(eventEl)).toBe('red')

      await pointer.press(point, async () => {
        await pointer.move(targetTimeGrid.pointForDateTime({ date: DAY_1 + 'T04:00', resourceId: 'b' }))
        await waitForSettle()

        const mirrorEl = getMirrorEls(getLaneEl(targetCalendar, 'b', DAY_1)!)[0]
        expect(mirrorEl).toBeTruthy()
        expect(getEventColor(mirrorEl)).not.toBe('red')
      })
      await waitForSettle()
    })
  })

  // 14. all-day classification is def-level
  // -----------------------------------------------------------------------------------------------

  describe('all-day and timed lanes', () => {
    const laneOptions: CalendarOptions = { ...options, initialView: 'resourceTimeGridDay' }

    it('render an all-day background event with def-level display in both the all-day row and the columns', () => {
      const calendar = initCalendar({
        ...laneOptions,
        events: [
          { start: DAY_1, allDay: true, display: 'background', resourceId: 'a' },
        ],
      })

      expect(getBgEventEls(getDayCellEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
      expect(getBgEventEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
    })

    // QUIRK: the lane split reads the def's own display, not the compiled one, so a source-level
    // (or calendar-level) background display keeps an all-day event in the all-day row only
    it('render an all-day background event with source-level display in the all-day row only', () => {
      const calendar = initCalendar({
        ...laneOptions,
        eventSources: [{
          display: 'background',
          events: [
            { start: DAY_1, allDay: true, resourceId: 'a' },
          ],
        }],
      })

      expect(getBgEventEls(getDayCellEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
      expect(getBgEventEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(0)
    })

    it('render a timed background event in the columns only', () => {
      const calendar = initCalendar({
        ...laneOptions,
        events: [
          buildEvent({ date: DAY_1, display: 'background', resourceId: 'a' }),
        ],
      })

      expect(getBgEventEls(getDayCellEl(calendar, 'a', DAY_1)!)).toHaveLength(0)
      expect(getBgEventEls(getLaneEl(calendar, 'a', DAY_1)!)).toHaveLength(1)
    })
  })

  // 15. inverse-background groups shared across resources
  // -----------------------------------------------------------------------------------------------

  describe('inverse-background events', () => {
    it('invert per resource, per group, with defs lacking instances and complements after other fills', () => {
      const calendar = initCalendar({
        ...options,
        initialView: 'resourceTimeGridDay',
        events: [
          // group g: a is busy 2-4 and 6-8, b only 6-8
          { groupId: 'g', display: 'inverse-background', start: DAY_1 + 'T02:00:00', end: DAY_1 + 'T04:00:00', resourceId: 'a' },
          { groupId: 'g', display: 'inverse-background', start: DAY_1 + 'T06:00:00', end: DAY_1 + 'T08:00:00', resourceIds: ['a', 'b'] },
          // group g2 for b has no instance in range: its complement is the whole day
          { groupId: 'g2', display: 'inverse-background', start: '2020-01-01T02:00:00', end: '2020-01-01T04:00:00', resourceId: 'b' },
          // a plain background event for b, emitted before the complements
          { display: 'background', start: DAY_1 + 'T10:00:00', end: DAY_1 + 'T11:00:00', resourceId: 'b', className: 'plain' },
        ],
      })
      const aFills = getBgEventEls(getLaneEl(calendar, 'a', DAY_1)!)
      const bFills = getBgEventEls(getLaneEl(calendar, 'b', DAY_1)!)

      expect(aFills).toHaveLength(3) // 0-2, 4-6, 8-24
      expect(bFills).toHaveLength(4) // the plain one, 0-6, 8-24, and g2's whole day
      expect(bFills[0].classList).toContain('plain')
      expect(bFills.slice(1).some((fillEl) => fillEl.classList.contains('plain'))).toBe(false)
    })
  })
})

// Utils
// -------------------------------------------------------------------------------------------------

// a timed 2-3am event, or an all-day one. keys are omitted rather than undefined: refiners would
// stringify an undefined resourceId
function buildEvent(props: {
  id?: string
  date: string
  allDay?: boolean
  resourceId?: string
  resourceIds?: string[]
  display?: string
}) {
  const event: any = {
    title: props.id || 'event',
    ...(props.allDay
      ? { start: props.date, allDay: true }
      : { start: props.date + 'T02:00:00', end: props.date + 'T03:00:00' }),
  }

  for (const key of ['id', 'resourceId', 'resourceIds', 'display'] as const) {
    if (props[key] !== undefined) {
      event[key] = props[key]
    }
  }

  return event
}

function buildSelection(isTimed: boolean, startDay: string, endDay: string) {
  return isTimed
    ? { start: startDay + 'T02:00:00', end: startDay + 'T04:00:00' }
    : { start: startDay, end: endDay, allDay: true }
}

// the distinct resources in the header, in order (with resources above dates, a resource's
// header repeats for each of its date cells)
function getHeaderResourceIds(calendar: Calendar): string[] {
  return [...new Set(new ResourceColumnsModel(calendar.el).getResourceHeaderIds())]
}

function findColumnEl(els: HTMLElement[], resourceId: string | null, date: string): HTMLElement | null {
  return els.find((el) => (
    el.getAttribute('data-date') === date && el.getAttribute('data-resource-id') === resourceId
  )) || null
}

// a timeGrid column. resourceId null for a placeholder
function getLaneEl(calendar: Calendar, resourceId: string | null, date: string): HTMLElement | null {
  return findColumnEl(new ResourceColumnsModel(calendar.el).getDayLaneEls(), resourceId, date)
}

// a resource dayGrid body cell, or a resource timeGrid all-day cell
function getDayCellEl(calendar: Calendar, resourceId: string | null, date: string): HTMLElement | null {
  return findColumnEl(new ResourceColumnsModel(calendar.el).getDayCellEls(), resourceId, date)
}

function getColumnEl(calendar: Calendar, family: Family, resourceId: string | null, date: string): HTMLElement | null {
  return family === 'timeGrid'
    ? getLaneEl(calendar, resourceId, date)
    : getDayCellEl(calendar, resourceId, date)
}

function countNonBusinessInColumn(calendar: Calendar, family: Family, resourceId: string | null, date: string): number {
  return getNonBusinessEls(getColumnEl(calendar, family, resourceId, date)!).length
}

function countHighlightsInColumn(calendar: Calendar, family: Family, resourceId: string | null, date: string): number {
  const columnEl = getColumnEl(calendar, family, resourceId, date)

  return columnEl ? queryParts(columnEl, 'highlight').length : 0
}

function getBgEventEls(el: HTMLElement): HTMLElement[] {
  return queryParts(el, 'backgroundEvent')
}

function getNonBusinessEls(el: HTMLElement): HTMLElement[] {
  return queryParts(el, 'nonBusinessHours')
}

function getEventMirrorEls(el: HTMLElement, eventId: string): HTMLElement[] {
  return getMirrorEls(el).filter((mirrorEl) => getElEventRange(mirrorEl)?.def.publicId === eventId)
}

function getSelectedEventEls(calendar: Calendar, eventId: string): HTMLElement[] {
  return getEventEls(calendar.el, eventId).filter((el) => el.classList.contains('is-selected'))
}

function getEventIds(el: HTMLElement): string[] {
  return getEventEls(el).map((eventEl) => getElEventRange(eventEl)!.def.publicId)
}

function getEventColor(eventEl: HTMLElement): string {
  return eventEl.style.getPropertyValue('--fc-event-color')
}

function expectSegFlags(eventEl: HTMLElement, isStart: boolean, isEnd: boolean) {
  expect(eventEl).toBeTruthy()
  expect(eventEl.classList.contains('seg-start'), 'isStart').toBe(isStart)
  expect(eventEl.classList.contains('seg-end'), 'isEnd').toBe(isEnd)
}

const PX_TOLERANCE = 5 // borders and event margins

function expectElSpansCells(el: HTMLElement, firstCellEl: HTMLElement, lastCellEl: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const firstRect = firstCellEl.getBoundingClientRect()
  const lastRect = lastCellEl.getBoundingClientRect()
  const left = Math.min(firstRect.left, lastRect.left)
  const right = Math.max(firstRect.right, lastRect.right)

  expect(Math.abs(rect.left - left)).toBeLessThan(PX_TOLERANCE)
  expect(Math.abs(rect.right - right)).toBeLessThan(PX_TOLERANCE)
}

function expectElWithinEl(el: HTMLElement, containerEl: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const containerRect = containerEl.getBoundingClientRect()

  expect(rect.left).toBeGreaterThanOrEqual(containerRect.left - PX_TOLERANCE)
  expect(rect.right).toBeLessThanOrEqual(containerRect.right + PX_TOLERANCE)
}

// the same resources, filtered view-wide only (a resource timeline), are all present
async function expectSurvivesViewWideFiltering(calendar: Calendar, resourceIds: string[]) {
  const viewType = calendar.view.type

  calendar.changeView('resourceTimelineWeek')
  await waitForSettle()
  expect(getTimelineResourceIds(calendar.el)).toEqual(resourceIds)
  calendar.changeView(viewType)
  await waitForSettle()
}

/*
Grabs the event at `grab` (in its lane), moves to `drop`, and runs `whileDragging` before releasing.
*/
async function dragTimedEvent(
  timeGrid: TimeGridModel,
  eventId: string,
  grab: { date: string, resourceId: string },
  drop: { date: string, resourceId: string },
  whileDragging: () => void,
): Promise<void> {
  const { point } = timeGrid.pointForEventAt(eventId, grab)

  await pointer.press(point, async () => {
    const dropPoint: Point = timeGrid.pointForDateTime(drop)
    await pointer.move(dropPoint)
    await waitForSettle()
    whileDragging()
  })
  await waitForSettle()
}
