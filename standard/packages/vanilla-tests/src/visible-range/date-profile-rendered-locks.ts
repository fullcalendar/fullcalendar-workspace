import { beforeEach, describe, expect, it } from 'vitest'
import { CalendarOptions } from 'fullcalendar'
import { DateProfileGenerator, addDays, strictModeFactor, markerKey, startOfDay, markerFromWallClockMs, dayOfWeek } from 'fullcalendar/protected-api'
import { initCalendar as initCalendarWithDefaults } from '../lib/calendar'
import { waitForSettle } from '../lib/settle'
import { getDayHeaderDates } from '../lib/view-dates'

/*
Rendered behavior locks for phase 10 (planning/phase-10-date-profile.md, step 0): datesSet's calls over a
navigation sequence, a custom dateProfileGeneratorClass's overrides (each step it overrides observed where
it's used, with the receiver), and the generator's identity
*/
describe('date profile rendered locks', () => {
  function initCalendar(options: CalendarOptions) {
    return initCalendarWithDefaults({
      timeZone: 'UTC',
      initialDate: '2024-03-08',
      now: '2024-03-08T10:00:00',
      ...options,
    })
  }

  function day(date) {
    return markerKey(date).slice(0, 10)
  }

  it('calls datesSet as before over a navigation sequence', async () => {
    let calls = []
    let calendar
    calendar = initCalendar({
      initialView: 'timeGridWeek',
      datesSet(arg) {
        // the first call is during initCalendar, before it returns the calendar: compare the API it was given
        calls.push([
          this === arg.view.calendar ? 'api' : 'other',
          arg.view.type,
          arg.start.toISOString(),
          arg.end.toISOString(),
          arg.startStr,
          arg.endStr,
          arg.timeZone,
        ].join(' '))
      },
    })

    await waitForSettle()

    // each action settles before the next, so each commit fires its own datesSet
    for (const act of [
      () => calendar.next(),
      () => calendar.prev(),
      () => calendar.gotoDate('2024-03-07'), // the same week
      () => calendar.changeView('dayGridMonth'),
      () => calendar.setOption('weekends', false),
      () => calendar.setOption('eventColor', 'red'), // unrelated
      () => calendar.incrementDate({ months: 2 }),
      () => calendar.today(),
    ]) {
      act()
      await waitForSettle()
    }

    // StrictMode doubles the initial call (see navigation/dates-set.ts)
    let expectedCalls = [
      ...Array(strictModeFactor).fill(EXPECTED_DATES_SET_CALLS[0]),
      ...EXPECTED_DATES_SET_CALLS.slice(1),
    ]
    expect(JSON.stringify(calls)).toBe(JSON.stringify(expectedCalls))
    expect(calls.every((call) => call.startsWith('api '))).toBe(true)
  })

  describe('a custom dateProfileGeneratorClass from a plugin\'s view', () => {
    let receivers: { [method: string]: any[] }

    function buildCalendar(Generator, extraOptions = {}) {
      return initCalendar({
        plugins: [{
          name: 'custom-generator-view',
          views: {
            custom: { type: 'timeGrid', duration: { days: 7 }, dateProfileGeneratorClass: Generator },
          },
        }],
        initialView: 'custom',
        ...extraOptions,
      })
    }

    function record(self, method) {
      (receivers[method] = receivers[method] || []).push(self)
    }

    beforeEach(() => {
      receivers = {}
    })

    // hides Wednesdays at construction time, through its own initHiddenDays
    class HideWednesdays extends DateProfileGenerator {
      initHiddenDays() {
        record(this, 'initHiddenDays')
        super.initHiddenDays()
        this.isHiddenDayHash[3] = true
      }
    }

    it('hides days from its constructor-time initHiddenDays, for the hidden-day consumers too', async () => {
      let calendar = buildCalendar(HideWednesdays)
      let generator = calendar.getCurrentData().dateProfileGenerator
      await waitForSettle()
      let headerDates = getDayHeaderDates(calendar.el)

      expect(receivers['initHiddenDays']).toEqual([generator])
      expect(headerDates).toEqual(['2024-03-08', '2024-03-09', '2024-03-10', '2024-03-11', '2024-03-12', '2024-03-14'])
    })

    // prev goes back two increments (calling super twice); next builds itself, without super
    class TwoBackOneForward extends DateProfileGenerator {
      buildPrev(currentDateProfile, currentDate, nowDate, forceToValid) {
        record(this, 'buildPrev')
        let once = super.buildPrev(currentDateProfile, currentDate, nowDate, forceToValid)
        return super.buildPrev(once, once.currentRange.start, nowDate, forceToValid)
      }

      buildNext(currentDateProfile, currentDate, nowDate, forceToValid) {
        record(this, 'buildNext')
        return this.build(addDays(currentDateProfile.currentRange.start, 1), nowDate, 1, forceToValid)
      }
    }

    it('navigates with its buildPrev and buildNext, for the toolbar too', () => {
      let calendar = buildCalendar(TwoBackOneForward, { validRange: { start: '2024-02-25' } })
      let generator = calendar.getCurrentData().dateProfileGenerator
      let starts = [day(calendar.getCurrentData().dateProfile.currentRange.start)]

      calendar.next()
      starts.push(day(calendar.getCurrentData().dateProfile.currentRange.start))
      calendar.prev()
      starts.push(day(calendar.getCurrentData().dateProfile.currentRange.start))

      expect(starts).toEqual(['2024-03-08', '2024-03-09', '2024-02-25']) // back two weeks, clamped to validRange
      expect(receivers['buildPrev'].every((self) => self === generator)).toBe(true)
      expect(receivers['buildNext'].every((self) => self === generator)).toBe(true)
      // the toolbar asks too (forceToValid false), so more calls than navigations
      expect(receivers['buildPrev'].length).toBeGreaterThan(1)
      expect(calendar.getCurrentData().toolbarProps.isPrevEnabled).toBe(EXPECTED_PREV_ENABLED_AFTER)
    })

    // a two-day range from any date, and a valid range that ends on the 20th
    class TwoDaysUntilThe20th extends DateProfileGenerator {
      buildCurrentRangeInfo(date, direction) {
        record(this, 'buildCurrentRangeInfo')
        let start = startOfDay(date)
        return { duration: { years: 0, months: 0, days: 2, milliseconds: 0 }, unit: 'day', range: { start, end: addDays(start, 2) } }
      }

      buildValidRange(nowDate) {
        record(this, 'buildValidRange')
        return { start: null, end: markerFromWallClockMs(Date.UTC(2024, 2, 20)) }
      }
    }

    it('builds with its buildCurrentRangeInfo and buildValidRange', () => {
      let calendar = buildCalendar(TwoDaysUntilThe20th)
      let { dateProfile } = calendar.getCurrentData()

      expect([day(dateProfile.currentRange.start), day(dateProfile.currentRange.end)]).toEqual(['2024-03-08', '2024-03-10'])
      expect(day(dateProfile.validRange.end)).toBe('2024-03-20')
      expect(receivers['buildCurrentRangeInfo'].length).toBeGreaterThan(0)
      expect(receivers['buildValidRange'].length).toBeGreaterThan(0)
    })

    // build overridden: the inherited buildPrev/buildNext (and the toolbar's) go through it
    class ShiftedBuild extends DateProfileGenerator {
      build(currentDate, nowDate, direction?, forceToValid?) {
        record(this, 'build')
        return super.build(addDays(currentDate, 1), nowDate, direction, forceToValid)
      }
    }

    it('navigates through its build with the inherited buildPrev and buildNext', () => {
      let calendar = buildCalendar(ShiftedBuild)
      let generator = calendar.getCurrentData().dateProfileGenerator
      let starts = [day(calendar.getCurrentData().dateProfile.currentRange.start)]
      let buildCnt = receivers['build'].length

      calendar.next()
      starts.push(day(calendar.getCurrentData().dateProfile.currentRange.start))
      calendar.prev()
      starts.push(day(calendar.getCurrentData().dateProfile.currentRange.start))

      expect(JSON.stringify(starts)).toBe(JSON.stringify(EXPECTED_SHIFTED_STARTS))
      expect(receivers['build'].length - buildCnt).toBe(EXPECTED_SHIFTED_BUILD_CALLS) // navigation and toolbar
      expect(receivers['build'].every((self) => self === generator)).toBe(true)
    })

    // skipHiddenDays overridden: the inherited trimHiddenDays goes through it (today's this.skipHiddenDays)
    class NoEndTrim extends DateProfileGenerator {
      skipHiddenDays(date, inc = 1, isExclusive = false) {
        record(this, 'skipHiddenDays')
        return isExclusive ? date : super.skipHiddenDays(date, inc, isExclusive) // never trims ends
      }
    }

    it('trims through its skipHiddenDays', () => {
      let calendar = buildCalendar(NoEndTrim, { weekends: false, initialDate: '2024-03-04' }) // a Monday
      let { renderRange } = calendar.getCurrentData().dateProfile
      expect(JSON.stringify([day(renderRange.start), day(renderRange.end)])).toBe(JSON.stringify(EXPECTED_NO_END_TRIM_RANGE))
      expect(receivers['skipHiddenDays'].length).toBeGreaterThan(0)
    })

    // a custom class on a table view (dayGrid) replaces the table range. (Before phase 10 it crashed: dayGrid
    // set a class too, and the view configs' merge combined the two into a function wrapper, which isn't a
    // constructor. dayGrid now sets a render-range function instead.) A single row: a dayGrid spanning weeks
    // needs whole weeks, which only the table range gives
    it('on a table view replaces the table range', () => {
      let calendar = initCalendar({
        plugins: [{
          name: 'custom-table-view',
          views: { customDays: { type: 'dayGrid', duration: { days: 4 }, dateProfileGeneratorClass: DateProfileGenerator } },
        }],
        initialView: 'customDays',
      })
      let { renderRange } = calendar.getCurrentData().dateProfile
      expect([day(renderRange.start), day(renderRange.end)]).toEqual(['2024-03-08', '2024-03-12'])
    })

    // a view's dateProfileRenderRange reaches only the base class: a custom class gets today's props
    // (no renderRange key), and its own buildRenderRange (here, the base's identity) applies
    it('doesn\'t receive the view\'s render range', () => {
      let constructorProps = []
      class RecordingGenerator extends DateProfileGenerator {
        constructor(props) {
          super(props)
          constructorProps.push(props)
        }
      }
      let pad = (range) => ({ start: addDays(range.start, -1), end: addDays(range.end, 1) })
      let calendar = initCalendar({
        plugins: [{
          name: 'custom-padded-view',
          views: {
            padded: { type: 'timeGrid', duration: { days: 4 }, dateProfileRenderRange: pad },
            customPadded: { type: 'timeGrid', duration: { days: 4 }, dateProfileRenderRange: pad, dateProfileGeneratorClass: RecordingGenerator },
          },
        }],
        initialView: 'padded',
      })
      let range = calendar.getCurrentData().dateProfile.renderRange
      expect([day(range.start), day(range.end)]).toEqual(['2024-03-07', '2024-03-13']) // padded

      calendar.changeView('customPadded')
      range = calendar.getCurrentData().dateProfile.renderRange
      expect([day(range.start), day(range.end)]).toEqual(['2024-03-08', '2024-03-12']) // not padded
      expect(constructorProps.length).toBeGreaterThan(0)
      expect(constructorProps.every((props) => !('renderRange' in props))).toBe(true)
    })

    // isHiddenDay is what the hidden-day consumers call; skipping reads the hash, so it isn't affected
    class HideThursdaysForConsumers extends DateProfileGenerator {
      isHiddenDay(dayOrDate) {
        record(this, 'isHiddenDay')
        let dow = typeof dayOrDate === 'number' ? dayOrDate : dayOfWeek(dayOrDate)
        return dow === 4 || super.isHiddenDay(dayOrDate)
      }
    }

    it('gives the hidden-day consumers its isHiddenDay', async () => {
      let calendar = buildCalendar(HideThursdaysForConsumers)
      await waitForSettle()
      let headerDates = getDayHeaderDates(calendar.el)

      expect(JSON.stringify(headerDates)).toBe(JSON.stringify(EXPECTED_THURSDAY_HEADER_DATES))
      expect(receivers['isHiddenDay'].length).toBeGreaterThan(0)
    })
  })

  describe('the generator', () => {
    // dayGridYear and multiMonthYear have the same generator inputs (table range, fixedWeekCount,
    // showNonCurrentDates), so switching between them keeps the generator and builds once
    it('is shared by views with the same inputs', () => {
      let callCnt = 0
      let calendar = initCalendar({
        initialView: 'dayGridYear',
        fixedWeekCount: true,
        showNonCurrentDates: false,
        validRange() {
          callCnt++
          return {}
        },
      })
      let generator = calendar.getCurrentData().dateProfileGenerator

      callCnt = 0
      calendar.changeView('multiMonthYear')
      expect(calendar.getCurrentData().dateProfileGenerator === generator).toBe(EXPECTED_YEAR_VIEWS_SHARE_GENERATOR)
      expect(callCnt).toBe(EXPECTED_YEAR_VIEW_SWITCH_CALLS)
    })

    // the render range is part of the generator's inputs: views differing only in it don't share one
    it('is new for a view with a different render range', () => {
      let padA = (range) => ({ start: addDays(range.start, -1), end: range.end })
      let padB = (range) => ({ start: range.start, end: addDays(range.end, 1) })
      let calendar = initCalendar({
        plugins: [{
          name: 'two-render-ranges',
          views: {
            a: { type: 'timeGrid', duration: { days: 4 }, dateProfileRenderRange: padA },
            b: { type: 'timeGrid', duration: { days: 4 }, dateProfileRenderRange: padB },
          },
        }],
        initialView: 'a',
      })
      let generator = calendar.getCurrentData().dateProfileGenerator
      calendar.changeView('b')
      expect(calendar.getCurrentData().dateProfileGenerator).not.toBe(generator)
      let range = calendar.getCurrentData().dateProfile.renderRange
      expect([day(range.start), day(range.end)]).toEqual(['2024-03-08', '2024-03-13'])
    })

    it('is kept across an unrelated option change, and new for a related one', () => {
      let calendar = initCalendar({ initialView: 'timeGridWeek' })
      let generator = calendar.getCurrentData().dateProfileGenerator

      calendar.setOption('eventColor', 'red')
      calendar.next()
      expect(calendar.getCurrentData().dateProfileGenerator).toBe(generator)

      calendar.setOption('hiddenDays', [1])
      expect(calendar.getCurrentData().dateProfileGenerator).not.toBe(generator)
    })
  })

  // recorded from the pre-phase-10 code
  // (a gotoDate within the same week rebuilds the profile, so it's called again; an unrelated option isn't)
  const EXPECTED_DATES_SET_CALLS = [
    'api timeGridWeek 2024-03-03T00:00:00.000Z 2024-03-10T00:00:00.000Z 2024-03-03T00:00:00Z 2024-03-10T00:00:00Z UTC',
    'api timeGridWeek 2024-03-10T00:00:00.000Z 2024-03-17T00:00:00.000Z 2024-03-10T00:00:00Z 2024-03-17T00:00:00Z UTC',
    'api timeGridWeek 2024-03-03T00:00:00.000Z 2024-03-10T00:00:00.000Z 2024-03-03T00:00:00Z 2024-03-10T00:00:00Z UTC',
    'api timeGridWeek 2024-03-03T00:00:00.000Z 2024-03-10T00:00:00.000Z 2024-03-03T00:00:00Z 2024-03-10T00:00:00Z UTC',
    'api dayGridMonth 2024-02-25T00:00:00.000Z 2024-04-07T00:00:00.000Z 2024-02-25T00:00:00Z 2024-04-07T00:00:00Z UTC',
    'api dayGridMonth 2024-02-26T00:00:00.000Z 2024-04-06T00:00:00.000Z 2024-02-26T00:00:00Z 2024-04-06T00:00:00Z UTC',
    'api dayGridMonth 2024-04-29T00:00:00.000Z 2024-06-08T00:00:00.000Z 2024-04-29T00:00:00Z 2024-06-08T00:00:00Z UTC',
    'api dayGridMonth 2024-02-26T00:00:00.000Z 2024-04-06T00:00:00.000Z 2024-02-26T00:00:00Z 2024-04-06T00:00:00Z UTC',
  ]
  const EXPECTED_SHIFTED_STARTS = ['2024-03-09', '2024-03-17', '2024-03-11'] // each build a day later
  const EXPECTED_SHIFTED_BUILD_CALLS = 8 // two navigations, each its build and the toolbar's three
  const EXPECTED_NO_END_TRIM_RANGE = ['2024-03-04', '2024-03-11'] // the end isn't trimmed back from the weekend
  const EXPECTED_YEAR_VIEWS_SHARE_GENERATOR = true
  const EXPECTED_YEAR_VIEW_SWITCH_CALLS = 4 // no rebuild for a new generator: the view change's build and the toolbar's three
  const EXPECTED_PREV_ENABLED_AFTER = false // two more weeks back is before validRange
  const EXPECTED_THURSDAY_HEADER_DATES = ['2024-03-08', '2024-03-09', '2024-03-10', '2024-03-11', '2024-03-12', '2024-03-13']
})
