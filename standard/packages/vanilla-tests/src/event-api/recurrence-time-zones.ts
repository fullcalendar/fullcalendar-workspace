import { describe, expect, it } from 'vitest'
import { Calendar, CalendarOptions, EventInput } from 'fullcalendar'
import rrulePlugin from '@fullcalendar/rrule'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { TimeGridModel } from '../lib/models/time-grid'
import { waitForSettle } from '../lib/settle'

/*
Which clock a recurring event's rule repeats on, and the moments that gives. None of it may depend on the
system's time zone: run them with another, like `TEST_TZ=Asia/Tokyo pnpm exec vitest run <this file>`
*/
describe('time zones of recurring events', () => {
  function initRecurring(event: EventInput, options: CalendarOptions): Calendar {
    return initCalendar({ plugins: [rrulePlugin], initialView: 'timeGridWeek', events: [event], ...options })
  }

  function getStarts(calendar: Calendar): string[] {
    return calendar.getEvents().map((event) => event.startStr)
  }

  const getRange = ([event]: { startStr: string, endStr: string }[]) => [event.startStr, event.endStr]

  describe('an rrule string with a TZID', () => {
    // https://github.com/fullcalendar/fullcalendar/issues/6932
    // https://github.com/fullcalendar/fullcalendar/issues/7921
    it('is timed, on that zone\'s clock', async () => {
      const calendar = initRecurring({
        rrule: 'DTSTART;TZID=America/Los_Angeles:20250301T210000\nRRULE:FREQ=WEEKLY;BYDAY=SA,SU,MO',
      }, { timeZone: 'America/New_York', initialDate: '2025-03-09' })
      await waitForSettle()
      expect(getStarts(calendar)).toEqual([
        '2025-03-09T00:00:00-05:00', // saturday at 21:00 in Los Angeles
        '2025-03-10T00:00:00-04:00',
        '2025-03-11T00:00:00-04:00',
      ])
      expect(calendar.getEvents()[0].allDay).toBe(false)
    })

    it('is the same in a calendar in UTC, where the time changes with daylight saving', () => {
      const calendar = initRecurring({
        rrule: 'DTSTART;TZID="America/New_York":20250301T090000\nRRULE:FREQ=DAILY',
      }, { timeZone: 'UTC', initialDate: '2025-03-08', initialView: 'timeGrid', duration: { days: 2 } })
      expect(getStarts(calendar)).toEqual(['2025-03-08T14:00:00Z', '2025-03-09T13:00:00Z'])
    })

    it.each([
      // https://github.com/fullcalendar/fullcalendar/issues/6834
      ['no end', 'DTSTART;TZID=Europe/Lisbon:20220425T113000\nRRULE:FREQ=DAILY;INTERVAL=1', '2022-04-25', [
        '2022-04-25T11:30:00+01:00', '2022-04-26T11:30:00+01:00', '2022-04-27T11:30:00+01:00',
        '2022-04-28T11:30:00+01:00', '2022-04-29T11:30:00+01:00', '2022-04-30T11:30:00+01:00',
      ]],
      // https://github.com/fullcalendar/fullcalendar/issues/6833
      ['a COUNT', 'DTSTART;TZID=Europe/Lisbon:20220425T123000\nRRULE:FREQ=DAILY;INTERVAL=1;COUNT=3', '2022-04-25', [
        '2022-04-25T12:30:00+01:00', '2022-04-26T12:30:00+01:00', '2022-04-27T12:30:00+01:00',
      ]],
      // https://github.com/fullcalendar/fullcalendar/issues/7190
      ['an UNTIL, weeks later', (
        'DTSTART;TZID=Europe/Lisbon:20230201T130000\nRRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=TU,TH;UNTIL=20230331T235959'
      ), '2023-03-26', ['2023-03-28T13:00:00+01:00', '2023-03-30T13:00:00+01:00']],
    ])('has every occurrence, with %s', (_desc, rrule, initialDate, expected) => {
      const calendar = initRecurring({ rrule }, { timeZone: 'Europe/Lisbon', initialDate })
      expect(getStarts(calendar)).toEqual(expected)
    })
  })

  describe('an rrule object with a tzid', () => {
    it.each<[string, string | Date]>([
      ['a string', '2025-03-01T21:00:00'],
      ['a Date, whose UTC fields are the reading', new Date(Date.UTC(2025, 2, 1, 21))],
    ])('repeats on that zone\'s clock, when dtstart is %s', (_desc, dtstart) => {
      const calendar = initRecurring({
        allDay: false,
        rrule: { dtstart, tzid: 'Asia/Tokyo', freq: 'weekly', byweekday: 'mo' },
      }, { timeZone: 'America/New_York', initialDate: '2025-03-09' })
      expect(getStarts(calendar)).toEqual(['2025-03-10T08:00:00-04:00'])
    })

    it('is on the same day in every time zone, when dtstart is a day', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2025-03-01', tzid: 'Asia/Tokyo', freq: 'weekly', byweekday: 'mo' },
      }, { timeZone: 'America/New_York', initialDate: '2025-03-09' })
      expect(getStarts(calendar)).toEqual(['2025-03-10'])
    })
  })

  describe('an rrule whose dtstart has an offset', () => {
    // https://github.com/fullcalendar/fullcalendar/issues/6815
    it('names weekdays on the offset\'s clock', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2022-04-14T01:30:00+02:00', freq: 'weekly', byweekday: ['th'] },
      }, { timeZone: 'Europe/Berlin', initialDate: '2022-04-21' })
      expect(getStarts(calendar)).toEqual(['2022-04-21T01:30:00+02:00'])
    })

    it('names hours on the offset\'s clock, which doesn\'t change with daylight saving', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2025-03-01T09:00:00-05:00', freq: 'daily', byhour: [9, 17] },
      }, { timeZone: 'America/New_York', initialDate: '2025-03-09', initialView: 'timeGridDay' })
      expect(getStarts(calendar)).toEqual(['2025-03-09T10:00:00-04:00', '2025-03-09T18:00:00-04:00'])
    })

    it('counts months on the offset\'s clock', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2025-04-30T21:00:00-04:00', freq: 'monthly' },
      }, { timeZone: 'America/New_York', initialDate: '2025-05-15', initialView: 'dayGridMonth' })
      expect(getStarts(calendar)).toEqual(['2025-04-30T21:00:00-04:00', '2025-05-30T21:00:00-04:00'])
    })

    it('excludes a Date by its moment', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2022-04-14T01:30:00+02:00', freq: 'weekly' },
        exdate: new Date('2022-04-21T01:30:00+02:00'),
      }, { timeZone: 'Europe/Berlin', initialDate: '2022-04-21' })
      expect(getStarts(calendar)).toEqual([])
    })

    it('is an error in a string', () => {
      const calendar = initCalendar({ plugins: [rrulePlugin] })
      expect(() => {
        calendar.addEvent({ rrule: 'DTSTART:20221019T210000-0400\nRRULE:FREQ=DAILY' })
      }).toThrow(/offset.*TZID/)
    })
  })

  describe('a date with a Z', () => {
    const options = { timeZone: 'America/New_York', initialDate: '2026-01-05' }

    // https://github.com/fullcalendar/fullcalendar/issues/7805 (with an iCalendar feed)
    it.each([
      ['a rule with no time zone', 'DTSTART:20260105T210000'],
      ['a rule in a time zone', 'DTSTART;TZID=America/New_York:20260105T210000'],
    ])('in UNTIL is the last moment of %s', (_desc, dtstart) => {
      const calendar = initRecurring({ rrule: `${dtstart}\nRRULE:FREQ=DAILY;UNTIL=20260108T020000Z` }, options)
      expect(getStarts(calendar)).toEqual([
        '2026-01-05T21:00:00-05:00', '2026-01-06T21:00:00-05:00', '2026-01-07T21:00:00-05:00',
      ])
    })

    it('in EXDATE excludes that moment, and changes nothing else', () => {
      const calendar = initRecurring({
        rrule: 'DTSTART:20260105T210000\nRRULE:FREQ=DAILY;COUNT=3\nEXDATE:20260107T020000Z',
      }, options)
      expect(getStarts(calendar)).toEqual(['2026-01-05T21:00:00-05:00', '2026-01-07T21:00:00-05:00'])
    })

    it('in RDATE adds that moment, which UNTIL doesn\'t cut off', () => {
      const calendar = initRecurring({
        rrule: 'DTSTART:20260105T210000\nRRULE:FREQ=DAILY;UNTIL=20260106T210000\nRDATE:20260109T150000Z',
      }, options)
      expect(getStarts(calendar)).toEqual([
        '2026-01-05T21:00:00-05:00', '2026-01-06T21:00:00-05:00', '2026-01-09T10:00:00-05:00',
      ])
    })
  })

  it.each([
    ['with no time zone', 'EXDATE:20260106T210000,20260107T210000'],
    ['in another time zone', 'EXDATE;TZID=America/Los_Angeles:20260106T180000,20260107T180000'],
    ['on two lines', 'EXDATE:20260106T210000\nEXDATE:20260107T210000'],
  ])('excludes several EXDATEs %s', (_desc, exdates) => {
    const calendar = initRecurring({
      rrule: `DTSTART:20260105T210000\nRRULE:FREQ=DAILY;COUNT=4\n${exdates}`,
    }, { timeZone: 'America/New_York', initialDate: '2026-01-05' })
    expect(getStarts(calendar)).toEqual(['2026-01-05T21:00:00-05:00', '2026-01-08T21:00:00-05:00'])
  })

  describe.each(['UTC', 'America/New_York', 'Asia/Tokyo'])('a rule of days, in %s', (timeZone) => {
    const options = { timeZone, initialDate: '2026-01-05', initialView: 'dayGridWeek' }
    const initDays = (lines: string) => initRecurring({
      rrule: `DTSTART;TZID=America/New_York;VALUE=DATE:20260105\nRRULE:FREQ=DAILY;${lines}`, allDay: true,
    }, options)

    it.each(['20260107', '20260107T000000Z', '20260107T235959Z'])('goes until the day that UNTIL=%s reads', (until) => {
      expect(getStarts(initDays(`UNTIL=${until}`))).toEqual(['2026-01-05', '2026-01-06', '2026-01-07'])
    })

    it.each([
      'EXDATE:20260106T000000Z', 'EXDATE;TZID=America/New_York:20260106', 'EXDATE;TZID=Asia/Tokyo;VALUE=DATE:20260106',
    ])('leaves out the day of %s', (line) => {
      expect(getStarts(initDays(`COUNT=3\n${line}`))).toEqual(['2026-01-05', '2026-01-07'])
    })

    it.each(['RDATE;TZID=Asia/Tokyo:20260108', 'RDATE:20260108T000000Z'])('has the day of %s', (line) => {
      expect(getStarts(initDays(`COUNT=1\n${line}`))).toEqual(['2026-01-05', '2026-01-08'])
    })
  })

  // https://github.com/fullcalendar/fullcalendar/issues/7628
  it('accepts DTSTART= instead of DTSTART:', () => {
    const calendar = initRecurring({
      rrule: 'DTSTART=20260105T210000\nRRULE:FREQ=DAILY;COUNT=2',
    }, { timeZone: 'America/New_York', initialDate: '2026-01-05' })
    expect(getStarts(calendar)).toEqual(['2026-01-05T21:00:00-05:00', '2026-01-06T21:00:00-05:00'])
  })

  // as in rrule.js
  it('starts every rule at the first DTSTART', () => {
    const calendar = initRecurring({
      rrule: 'DTSTART:20260105T210000\nRRULE:FREQ=DAILY;COUNT=3\nEXRULE:DTSTART=20260106T210000;FREQ=WEEKLY',
    }, { timeZone: 'America/New_York', initialDate: '2026-01-05' })
    expect(getStarts(calendar)).toEqual(['2026-01-06T21:00:00-05:00', '2026-01-07T21:00:00-05:00'])
  })

  // in New York, where the clock skips 02:00 to 03:00 on 2024-03-10 and repeats 01:00 to 02:00 on 2024-11-03
  describe('around a daylight saving change', () => {
    const springOptions = { timeZone: 'America/New_York', initialDate: '2024-03-10', initialView: 'timeGridDay' }
    const fallOptions = { ...springOptions, initialDate: '2024-11-03' }

    it('draws an exact occurrence in the second of two repeated hours', () => {
      const calendar = initRecurring({ rrule: 'DTSTART:20241101T063000Z\nRRULE:FREQ=DAILY' }, fallOptions)
      expect(getStarts(calendar)).toEqual(['2024-11-03T01:30:00-05:00'])
    })

    it('keeps each hourly occurrence\'s id in the repeated hour, when another is excluded', () => {
      const getIds = (exdate: string[]) => {
        const calendar = initRecurring({
          id: 'a', rrule: { dtstart: '2024-11-03T05:00:00Z', freq: 'hourly', count: 3 }, exdate,
        }, fallOptions)
        return Object.keys(calendar.getCurrentData().eventStore.instances).map((id) => id.replace(/^[^:]*/, ''))
      }
      const ids = getIds([])
      expect(ids).toHaveLength(3)
      expect(getIds(['2024-11-03T05:00:00Z'])).toEqual(ids.slice(1))
    })

    it('has one occurrence at the hour that an hourly rule gives twice', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2024-03-10T01:00:00', freq: 'hourly', count: 4 },
      }, springOptions)
      expect(getStarts(calendar)).toEqual([
        '2024-03-10T01:00:00-05:00', '2024-03-10T03:00:00-04:00', '2024-03-10T04:00:00-04:00',
      ])
    })

    it.each([
      ['an rrule', { rrule: { dtstart: '2024-01-01T22:00:00', freq: 'daily' } }],
      ['an rrule in UTC', { rrule: { dtstart: '2024-11-01T02:00:00Z', freq: 'daily' } }],
      ['a simple rule', { startTime: '22:00' }],
    ])('adds a duration in real time, to %s', (_desc, rule) => {
      const calendar = initRecurring({ ...rule, duration: '08:00' }, { ...fallOptions, initialDate: '2024-11-02' })
      const events = calendar.getEvents().filter((event) => event.startStr.startsWith('2024-11-02'))
      expect(getRange(events)).toEqual(['2024-11-02T22:00:00-04:00', '2024-11-03T05:00:00-05:00'])
    })

    it('adds a duration of days on the rule\'s clock', () => {
      const calendar = initRecurring({
        rrule: 'DTSTART;TZID=America/New_York:20241101T220000\nRRULE:FREQ=DAILY', duration: { days: 1 },
      }, { ...fallOptions, timeZone: 'UTC' })
      expect(getRange(calendar.getEvents().filter((event) => event.startStr.startsWith('2024-11-03T02'))))
        .toEqual(['2024-11-03T02:00:00Z', '2024-11-04T03:00:00Z'])
    })

    it('ends at an endTime by the clock', () => {
      const calendar = initRecurring({ startTime: '22:00', endTime: '30:00' }, { ...fallOptions, initialDate: '2024-11-02' })
      const events = calendar.getEvents().filter((event) => event.startStr.startsWith('2024-11-02'))
      expect(getRange(events)).toEqual(['2024-11-02T22:00:00-04:00', '2024-11-03T06:00:00-05:00'])
    })

    it('still has an occurrence that only reaches the view because an hour was skipped', () => {
      const calendar = initRecurring({
        rrule: { dtstart: '2024-03-01T22:00:00', freq: 'daily' }, duration: { hours: 26 },
      }, { ...springOptions, initialDate: '2024-03-11' })
      const starts = calendar.getEvents().filter((event) => event.end! > calendar.view.activeStart).map((event) => event.startStr)
      expect(starts).toContain('2024-03-09T22:00:00-05:00') // ends at 01:00 on the 11th
    })
  })

  it('has both a time on the calendar\'s clock and an RDATE that reads the same in UTC', () => {
    const calendar = initRecurring({
      rrule: 'DTSTART:20260105T090000\nRRULE:FREQ=DAILY;COUNT=1\nRDATE:20260105T090000Z',
    }, { timeZone: 'America/New_York', initialDate: '2026-01-05' })
    expect(getStarts(calendar)).toEqual(['2026-01-05T04:00:00-05:00', '2026-01-05T09:00:00-05:00'])
  })

  it('has every all-day occurrence in a zone that skipped a day', () => {
    const calendar = initRecurring({
      rrule: 'DTSTART;VALUE=DATE:20111229\nRRULE:FREQ=DAILY;COUNT=3',
    }, { timeZone: 'Pacific/Apia', initialDate: '2011-12-29', initialView: 'dayGridWeek' })
    expect(getStarts(calendar)).toEqual(['2011-12-29', '2011-12-30', '2011-12-31'])
  })

  it.each([
    ['2025-03-01', ['2025-01-30', '2025-01-31']], // "February 30" and "February 31" are March 2 and 3
    ['2025-03-31', ['2025-03-01']],
  ])('has month-long occurrences that end in a view of %s', (initialDate, expectedStarts) => {
    const calendar = initRecurring({
      rrule: { dtstart: expectedStarts[0], freq: 'daily', count: expectedStarts.length }, duration: { months: 1 },
    }, { timeZone: 'UTC', initialDate, initialView: 'dayGridDay' })
    expect(getStarts(calendar)).toEqual(expectedStarts)
  })

  describe('after a timeZone change', () => {
    const rules: [string, EventInput][] = [
      ['a simple rule', { id: 'a', startTime: '02:00' }],
      ['an rrule', { id: 'a', rrule: { dtstart: '2023-02-01T02:00:00', freq: 'daily' } }],
    ]
    const options = { timeZone: 'America/New_York', initialDate: '2023-02-07', initialView: 'timeGridDay' }

    it.each(rules)('has the occurrences of %s that are in the view now', async (_desc, event) => {
      const calendar = initRecurring(event, options)
      expect(getStarts(calendar)).toEqual(['2023-02-07T02:00:00-05:00'])
      calendar.setOption('timeZone', 'Pacific/Honolulu')
      expect(getStarts(calendar)).toEqual(['2023-02-07T21:00:00-10:00'])
      await waitForSettle()
      expect(getEventEls(calendar.el, 'a')).toHaveLength(1)
    })

    it.each(rules)('keeps %s on its first clock when it\'s given again, also with new dates', (_desc, event) => {
      const calendar = initRecurring(event, options)
      calendar.setOption('timeZone', 'Pacific/Honolulu')
      calendar.setOption('events', [{ ...event, title: 'changed' }])
      expect(getStarts(calendar)).toEqual(['2023-02-07T21:00:00-10:00'])
      expect(calendar.getEvents()[0].title).toBe('changed')

      calendar.setOption('events', [event.rrule
        ? { ...event, rrule: { ...event.rrule as object, dtstart: '2023-02-01T03:00:00' } }
        : { ...event, startTime: '03:00' },
      ])
      expect(getStarts(calendar)).toEqual(['2023-02-07T22:00:00-10:00'])
    })

    it.each<[string, EventInput]>([
      ['a simple rule', { daysOfWeek: [1] }],
      ['an rrule', { rrule: { dtstart: '2023-01-02', freq: 'weekly' } }],
    ])('keeps the all-day occurrences of %s on their days', (_desc, event) => {
      const calendar = initRecurring(event, { ...options, initialView: 'dayGridWeek' })
      calendar.setOption('timeZone', 'America/Los_Angeles')
      expect(getStarts(calendar)).toEqual(['2023-02-06'])
      calendar.next()
      calendar.prev()
      expect(getStarts(calendar)).toEqual(['2023-02-06'])
    })
  })

  it('reverts an occurrence that was dropped on the all-day row, after navigating', async () => {
    let revert: () => void
    const calendar = initRecurring({ id: 'a', daysOfWeek: [1, 3], startTime: '09:00', endTime: '10:00' }, {
      timeZone: 'America/New_York',
      initialDate: '2024-01-08',
      editable: true,
      dragScroll: false,
      eventDrop: (info) => { revert = info.revert },
    })
    await waitForSettle()
    const timeGrid = new TimeGridModel(calendar.el)
    await timeGrid.dragEvent('a', '2024-01-08T09:00', () => timeGrid.allDay.pointForDate('2024-01-08'))
    expect(getStarts(calendar)).toEqual(['2024-01-08', '2024-01-10'])

    calendar.next()
    expect(getStarts(calendar)).toEqual(['2024-01-15', '2024-01-17'])
    revert!()
    expect(getStarts(calendar).slice(0, 2)).toEqual(['2024-01-15T09:00:00-05:00', '2024-01-17T09:00:00-05:00'])
    calendar.prev()
    expect(getStarts(calendar)).toEqual(['2024-01-08T09:00:00-05:00', '2024-01-10T09:00:00-05:00'])
  })

  // 7.1.5 asked rrule.js for a day more on each side of the view and kept what it gave, in every time zone
  describe.each(['Pacific/Pago_Pago', 'UTC', 'Pacific/Kiritimati'])('an endless rule, in a day view in %s', (timeZone) => {
    const options = { timeZone, initialDate: '2026-01-07', initialView: 'timeGridDay' }
    const getHours = (calendar: Calendar) => getStarts(calendar).map((startStr) => startStr.slice(0, 13))

    it('has only the occurrences that overlap the view', () => {
      const calendar = initRecurring({ rrule: 'DTSTART:20260101T000000\nRRULE:FREQ=HOURLY', duration: '00:30' }, options)
      expect(getHours(calendar)).toEqual(Array.from({ length: 24 }, (_, hour) => `2026-01-07T${String(hour).padStart(2, '0')}`))
    })

    it.each([
      ['02:00', ['2026-01-06T23', '2026-01-07T23']],
      ['01:00', ['2026-01-07T23']],
    ])('has an occurrence from the day before only if it reaches into the view, given a duration of %s', (duration, expected) => {
      const calendar = initRecurring({ rrule: 'DTSTART:20260101T230000\nRRULE:FREQ=DAILY', duration }, options)
      expect(getHours(calendar)).toEqual(expected)
    })

    it('has one occurrence of a daily rule in UTC', () => {
      const calendar = initRecurring({ rrule: 'DTSTART:20260101T120000Z\nRRULE:FREQ=DAILY', duration: '00:30' }, options)
      expect(getStarts(calendar)).toHaveLength(1)
      expect(calendar.getEvents()[0].start! >= calendar.view.activeStart).toBe(true)
      expect(calendar.getEvents()[0].start! < calendar.view.activeEnd).toBe(true)
    })

    it('has one occurrence of a daily all-day rule', () => {
      const calendar = initRecurring({ rrule: 'DTSTART;VALUE=DATE:20260101\nRRULE:FREQ=DAILY' }, { ...options, initialView: 'dayGridDay' })
      expect(getStarts(calendar)).toEqual(['2026-01-07'])
    })
  })

  it('has an occurrence from the night before the view, after a revert to timed', async () => {
    let revert: () => void
    const calendar = initRecurring({ id: 'a', startTime: '22:00', duration: '08:00' }, {
      timeZone: 'America/New_York',
      initialDate: '2024-01-08',
      editable: true,
      dragScroll: false,
      eventDrop: (info) => { revert = info.revert },
    })
    await waitForSettle()
    const timeGrid = new TimeGridModel(calendar.el)
    await timeGrid.dragEvent('a', '2024-01-09T02:00', () => timeGrid.allDay.pointForDate('2024-01-08'))
    calendar.next()
    calendar.next()
    expect(getStarts(calendar)).not.toContain('2024-01-20')
    revert!()
    expect(getStarts(calendar)).toContain('2024-01-20T22:00:00-05:00')
  })
})
