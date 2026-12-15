import { afterEach, describe, expect, it } from 'vitest'
import fetchMock from 'fetch-mock'
import { Calendar, CalendarOptions } from 'fullcalendar'
import iCalendarPlugin from '@fullcalendar/icalendar'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { whenLoaded } from '../lib/event-sources'
import { getEventTitles } from '../lib/models/event-content'
import allDayEvent from './icalendar-data/all-day-event.ics?raw'
import meetingWithMungedStart from './icalendar-data/meeting-with-munged-start.ics?raw'
import multidayEvent from './icalendar-data/multiday-event.ics?raw'
import multipleEventsOneMunged from './icalendar-data/multiple-events-one-munged.ics?raw'
import multipleMultidayEvents from './icalendar-data/multiple-multiday-events.ics?raw'
import mungedOneHourMeeting from './icalendar-data/munged-one-hour-meeting.ics?raw'
import oneHourMeeting from './icalendar-data/one-hour-meeting.ics?raw'
import recurrenceId from './icalendar-data/recurrence-id.ics?raw'
import recurringWeekly from './icalendar-data/recurring-weekly.ics?raw'
import recurringWeeklyWithCount from './icalendar-data/recurring-weekly-with-count.ics?raw'
import recurringWeeklyWithoutEnd from './icalendar-data/recurring-weekly-without-end.ics?raw'
import timedMeetingWithDuration from './icalendar-data/timed-meeting-with-duration.ics?raw'
import timedMeetingWithoutEnd from './icalendar-data/timed-meeting-without-end.ics?raw'

/*
iCalendar feeds (format: 'ics'), with fetch mocked.
*/
describe('iCalendar event source', () => {
  const FEED_URL = 'https://feed.test/my-feed.ics'
  const options = {
    plugins: [iCalendarPlugin],
    initialView: 'dayGridMonth',
    initialDate: '2019-04-10', // the month shows Mar 31 - May 11
  }

  afterEach(() => {
    fetchMock.restore()
  })

  function mockFeed(ics: string): void {
    fetchMock.get(/my-feed\.ics/, {
      headers: { 'content-type': 'text/calendar' },
      body: ics,
    })
  }

  async function loadFeed(ics: string, extraOptions: CalendarOptions = {}): Promise<Calendar> {
    mockFeed(ics)
    const calendar = initCalendar({
      ...options,
      ...extraOptions,
      events: { url: FEED_URL, format: 'ics' },
    })
    await whenLoaded(calendar)
    return calendar
  }

  function getEventSummaries(calendar: Calendar): [string, string, string | null, boolean][] {
    return calendar.getEvents().map((event) => [event.title, event.startStr, event.endStr || null, event.allDay])
  }

  it('requests the feed URL without range params', async () => {
    const calendar = await loadFeed(oneHourMeeting)

    expect(fetchMock.calls()).toHaveLength(1)
    expect(fetchMock.lastUrl()).toBe(FEED_URL)
    expect(calendar.getEvents()).toHaveLength(1)
  })

  it('adds a timed meeting', async () => {
    const calendar = await loadFeed(oneHourMeeting)

    expect(getEventSummaries(calendar)).toEqual([
      ['Hour long meeting', '2019-04-15T09:30:00Z', '2019-04-15T10:30:00Z', false],
    ])
    expect(getEventEls(calendar.el)).toHaveLength(1)
  })

  it('adds a timed meeting in a named time zone', async () => {
    const calendar = await loadFeed(oneHourMeeting, { timeZone: 'Europe/Paris' })

    expect(getEventSummaries(calendar)).toEqual([
      ['Hour long meeting', '2019-04-15T11:30:00+02:00', '2019-04-15T12:30:00+02:00', false],
    ])
  })

  it('adds an all-day event, with its non-date props', async () => {
    const calendar = await loadFeed(allDayEvent)

    expect(getEventSummaries(calendar)).toEqual([
      ['First conference', '2019-04-15', null, true],
    ])
    const event = calendar.getEvents()[0]
    expect(event.url).toBe('https://fullcalendar.io/')
    expect(event.extendedProps.description).toBe('this is the description')
    expect(event.extendedProps.location).toBe('this is the location')
    expect(getEventEls(calendar.el)).toHaveLength(1)
  })

  it('adds a multi-day event', async () => {
    const calendar = await loadFeed(multidayEvent)

    expect(getEventSummaries(calendar)).toEqual([
      ['First conference', '2019-04-10', '2019-04-13', true],
    ])
    expect(getEventEls(calendar.el)).toHaveLength(1)
  })

  it('adds multiple multi-day events', async () => {
    const calendar = await loadFeed(multipleMultidayEvents)

    expect(getEventSummaries(calendar)).toEqual([
      ['First conference', '2019-04-10', '2019-04-13', true],
      ['Second conference', '2019-04-16', '2019-04-17', true],
    ])
    expect(getEventEls(calendar.el)).toHaveLength(2)
  })

  it('expands a weekly recurring meeting in the visible range, with its non-date props', async () => {
    const calendar = await loadFeed(recurringWeekly)

    const events = calendar.getEvents()
    expect(events.map((event) => event.startStr)).toEqual([
      '2019-04-01T15:30:00Z',
      '2019-04-08T15:30:00Z',
      '2019-04-15T15:30:00Z',
      '2019-04-22T15:30:00Z',
      '2019-04-29T15:30:00Z',
      '2019-05-06T15:30:00Z',
    ])
    expect(events[0].endStr).toBe('2019-04-01T16:30:00Z')
    expect(events[0].title).toBe('Weekly Monday meeting')
    expect(events[0].url).toBe('https://fullcalendar.io/')
    expect(events[0].extendedProps.description).toBe('this is the description')
    expect(events[0].extendedProps.location).toBe('this is the location')
    expect(getEventEls(calendar.el)).toHaveLength(6)
  })

  it('expands a weekly recurring meeting without an end, leaving the end null', async () => {
    const calendar = await loadFeed(recurringWeeklyWithoutEnd)

    const events = calendar.getEvents()
    expect(events).toHaveLength(6)
    expect(events[0].startStr).toBe('2019-04-01T15:30:00Z')
    expect(events[0].end).toBeNull()
    expect(getEventEls(calendar.el)).toHaveLength(6)
  })

  // https://github.com/fullcalendar/fullcalendar/issues/6190
  // The 9 occurrences start in March. 5 of them fall in April's visible range.
  it('limits a recurring meeting by COUNT across months', async () => {
    const calendar = await loadFeed(recurringWeeklyWithCount)

    expect(calendar.getEvents().map((event) => event.startStr)).toEqual([
      '2019-04-01T15:30:00Z',
      '2019-04-08T15:30:00Z',
      '2019-04-15T15:30:00Z',
      '2019-04-22T15:30:00Z',
      '2019-04-29T15:30:00Z',
    ])
    expect(getEventEls(calendar.el)).toHaveLength(5)
  })

  // https://github.com/fullcalendar/fullcalendar/issues/6451
  it('lets a RECURRENCE-ID event replace its occurrence instead of doubling it', async () => {
    const calendar = await loadFeed(recurrenceId, {
      initialView: 'timeGridDay',
      initialDate: '2021-07-08',
      timeZone: 'Europe/Berlin',
    })

    // the plugin expands a day beyond each side of the range, so neighboring occurrences are present
    expect(getEventSummaries(calendar)).toEqual([
      ['Daily Recurring', '2021-07-07T14:00:00+02:00', '2021-07-07T14:30:00+02:00', false],
      ['Daily Recurring (Update-1)', '2021-07-08T14:15:00+02:00', '2021-07-08T14:45:00+02:00', false],
      ['Daily Recurring', '2021-07-09T14:00:00+02:00', '2021-07-09T14:30:00+02:00', false],
    ])
    const eventEls = getEventEls(calendar.el)
    expect(eventEls).toHaveLength(1)
    expect(eventEls[0].textContent).toContain('Daily Recurring (Update-1)')
  })

  it.each([
    ['without a DTSTART', mungedOneHourMeeting],
    ['with an invalid DTSTART', meetingWithMungedStart],
  ])('ignores an event %s', async (_desc, ics) => {
    const calendar = await loadFeed(ics)

    expect(calendar.getEvents()).toHaveLength(0)
    expect(getEventEls(calendar.el)).toHaveLength(0)
  })

  it('adds the valid event of a feed that also has an invalid one', async () => {
    const calendar = await loadFeed(multipleEventsOneMunged)

    expect(getEventSummaries(calendar)).toEqual([
      ['Valid conference', '2019-04-16', '2019-04-17', true],
    ])
    expect(getEventEls(calendar.el)).toHaveLength(1)
  })

  describe('durations', () => {
    it.each([
      [true, '2019-04-15T12:30:00Z'],
      [false, null],
    ])('with forceEventDuration %s, gives an event without DTEND or DURATION the default duration or null', async (
      forceEventDuration,
      expectedEnd,
    ) => {
      const calendar = await loadFeed(timedMeetingWithoutEnd, {
        forceEventDuration,
        defaultTimedEventDuration: '03:00',
      })

      expect(getEventSummaries(calendar)).toEqual([
        ['Hour long meeting', '2019-04-15T09:30:00Z', expectedEnd, false],
      ])
    })

    it('keeps the DURATION instead of the default duration', async () => {
      const calendar = await loadFeed(timedMeetingWithDuration, {
        forceEventDuration: true,
        defaultTimedEventDuration: '03:00',
      })

      expect(getEventSummaries(calendar)).toEqual([
        ['Hour long meeting', '2019-04-15T09:30:00Z', '2019-04-15T13:30:00Z', false],
      ])
    })

    it('gives an all-day event without an end defaultAllDayEventDuration', async () => {
      const calendar = await loadFeed(allDayEvent, {
        forceEventDuration: true,
        defaultAllDayEventDuration: { days: 2 },
      })

      expect(getEventSummaries(calendar)).toEqual([
        ['First conference', '2019-04-15', '2019-04-17', true],
      ])
    })
  })

  describe('time zones', () => {
    const EASTERN_VTIMEZONE = [ // as Outlook names and describes it
      'BEGIN:VTIMEZONE',
      'TZID:Eastern Standard Time',
      'BEGIN:STANDARD',
      'DTSTART:16010101T020000',
      'TZOFFSETFROM:-0400',
      'TZOFFSETTO:-0500',
      'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11',
      'END:STANDARD',
      'BEGIN:DAYLIGHT',
      'DTSTART:16010101T020000',
      'TZOFFSETFROM:-0500',
      'TZOFFSETTO:-0400',
      'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3',
      'END:DAYLIGHT',
      'END:VTIMEZONE',
    ]
    const BERLIN_2026_VTIMEZONE = [ // only describes one year
      'BEGIN:VTIMEZONE',
      'TZID:Europe/Berlin',
      'BEGIN:DAYLIGHT',
      'DTSTART:20260329T020000',
      'TZOFFSETFROM:+0100',
      'TZOFFSETTO:+0200',
      'END:DAYLIGHT',
      'BEGIN:STANDARD',
      'DTSTART:20261025T030000',
      'TZOFFSETFROM:+0200',
      'TZOFFSETTO:+0100',
      'END:STANDARD',
      'END:VTIMEZONE',
    ]
    const octoberToNovember = { initialView: 'dayGridMonth', initialDate: '2026-11-01', timeZone: 'America/New_York' }

    // each event is its lines
    function buildFeed(events: string[][], otherLines: string[] = []): string {
      return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        ...otherLines,
        ...events.flatMap((lines, i) => [
          'BEGIN:VEVENT',
          ...(lines.some((line) => line.startsWith('UID')) ? [] : [`UID:${i}`]),
          ...lines,
          'END:VEVENT',
        ]),
        'END:VCALENDAR',
      ].join('\r\n')
    }

    async function getDates(
      events: string[][],
      extraOptions: CalendarOptions = octoberToNovember,
      otherLines?: string[],
    ): Promise<string[]> {
      const calendar = await loadFeed(buildFeed(events, otherLines), extraOptions)
      return calendar.getEvents().map((event) => event.startStr + (event.end ? ` to ${event.endStr}` : ''))
    }

    // https://github.com/fullcalendar/fullcalendar/issues/7364
    // https://github.com/fullcalendar/fullcalendar/issues/7456
    it.each([
      ['a named time zone', 'DTSTART;TZID=America/Los_Angeles:20261110T090000', '2026-11-10T12:00:00-05:00'],
      ['a quoted one', 'DTSTART;TZID="America/Los_Angeles":20261110T090000', '2026-11-10T12:00:00-05:00'],
      ['one the feed describes', 'DTSTART;TZID=Eastern Standard Time:20261110T090000', '2026-11-10T09:00:00-05:00'],
      ['an unknown one', 'DTSTART;TZID=Nowhere:20261110T090000', '2026-11-10T09:00:00-05:00'],
      ['none', 'DTSTART:20261110T090000', '2026-11-10T09:00:00-05:00'],
      ['UTC', 'DTSTART:20261110T090000Z', '2026-11-10T04:00:00-05:00'],
      ['a day', 'DTSTART;VALUE=DATE;TZID=Asia/Tokyo:20261110', '2026-11-10'],
      ['UTC, in the second of two repeated hours', 'DTSTART:20261101T063000Z', '2026-11-01T01:30:00-05:00'],
      ['a reading that\'s repeated', 'DTSTART;TZID=America/New_York:20261101T013000', '2026-11-01T01:30:00-04:00'],
      ['one repeated in the feed\'s', 'DTSTART;TZID=Eastern Standard Time:20261101T013000', '2026-11-01T01:30:00-04:00'],
    ])('respects %s', async (_desc, line, expected) => {
      expect(await getDates([[line]], octoberToNovember, EASTERN_VTIMEZONE)).toEqual([expected])
    })

    it.each([
      ['America/New_York'],
      ['Eastern Standard Time'],
    ])('moves a reading that daylight saving skips forward in %s', async (tzid) => {
      expect(await getDates([
        [`DTSTART;TZID=${tzid}:20260308T013000`],
        [`DTSTART;TZID=${tzid}:20260308T023000`],
        [`DTSTART;TZID=${tzid}:20260308T033000`],
      ], { ...octoberToNovember, initialDate: '2026-03-01' }, EASTERN_VTIMEZONE)).toEqual([
        '2026-03-08T01:30:00-05:00',
        '2026-03-08T03:30:00-04:00',
        '2026-03-08T03:30:00-04:00',
      ])
    })

    it('reads times without a time zone in eventTimeZone, also when it changes', async () => {
      const calendar = await loadFeed(buildFeed([
        ['DTSTART:20261110T090000', 'RRULE:FREQ=DAILY;COUNT=2'],
        ['DTSTART;TZID=America/Los_Angeles:20261110T090000'],
      ]), { ...octoberToNovember, eventTimeZone: 'America/Chicago' })
      const getStarts = () => calendar.getEvents().map((event) => event.startStr)
      expect(getStarts()).toEqual(['2026-11-10T10:00:00-05:00', '2026-11-11T10:00:00-05:00', '2026-11-10T12:00:00-05:00'])

      const loaded = whenLoaded(calendar)
      calendar.setOption('eventTimeZone', 'America/New_York')
      await loaded
      expect(getStarts()).toEqual(['2026-11-10T09:00:00-05:00', '2026-11-11T09:00:00-05:00', '2026-11-10T12:00:00-05:00'])
    })

    it('uses its own data for a named time zone that the feed describes', async () => {
      expect(await getDates([
        ['DTSTART;TZID=Europe/Berlin:20260707T090000', 'RRULE:FREQ=YEARLY'],
      ], { initialView: 'dayGridMonth', initialDate: '2028-07-01', timeZone: 'UTC' }, BERLIN_2026_VTIMEZONE)).toEqual([
        '2028-07-07T07:00:00Z',
      ])
    })

    it('uses the calendar\'s clock when the feed names a time zone but doesn\'t describe it', async () => {
      expect(await getDates([
        ['DTSTART;TZID=Mine:20261110T090000'],
      ], octoberToNovember, ['BEGIN:VTIMEZONE', 'TZID:Mine', 'END:VTIMEZONE'])).toEqual(['2026-11-10T09:00:00-05:00'])
    })

    it('uses the feed\'s description of an abbreviation', async () => {
      const lines = EASTERN_VTIMEZONE.map((line) => line.replace('Eastern Standard Time', 'EST'))
      expect(await getDates([
        ['DTSTART;TZID=EST:20260707T090000'],
      ], { initialView: 'dayGridMonth', initialDate: '2026-07-01', timeZone: 'UTC' }, lines)).toEqual([
        '2026-07-07T13:00:00Z',
      ])
    })

    // https://github.com/fullcalendar/fullcalendar/issues/6870
    it('keeps the moments when the calendar\'s time zone changes, except of times without one', async () => {
      const calendar = await loadFeed(buildFeed([
        ['DTSTART;TZID=America/New_York:20261104T090000', 'RRULE:FREQ=DAILY;COUNT=2'],
        ['DTSTART;TZID=America/New_York:20261104T100000'],
        ['DTSTART:20261104T110000'],
      ]), octoberToNovember)
      const loaded = whenLoaded(calendar)
      calendar.setOption('timeZone', 'America/Chicago')
      await loaded
      expect(calendar.getEvents().map((event) => event.startStr)).toEqual([
        '2026-11-04T08:00:00-06:00',
        '2026-11-05T08:00:00-06:00',
        '2026-11-04T09:00:00-06:00',
        '2026-11-04T11:00:00-06:00',
      ])
    })

    it('repeats on the clock of the start\'s time zone', async () => {
      expect(await getDates([ // Los Angeles is a day behind, so Mondays are Tuesdays in UTC
        ['DTSTART;TZID=America/Los_Angeles:20261026T220000', 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3'],
      ], { ...octoberToNovember, timeZone: 'UTC' })).toEqual([
        // the view starts Nov 1
        '2026-11-03T06:00:00Z',
        '2026-11-10T06:00:00Z',
      ])
    })

    // https://github.com/fullcalendar/fullcalendar/issues/7805
    it.each([
      ['America/New_York', '20261112T020000Z', 3],
      ['America/New_York', '20261112T015959Z', 2],
      ['America/New_York', '20261111T210000', 3], // not standard
      ['America/New_York', '20261111T205959', 2],
      ['Eastern Standard Time', '20261112T020000Z', 3],
      ['Eastern Standard Time', '20261112T015959Z', 2],
    ])('in %s, ends a rule at the moment of UNTIL=%s', async (tzid, until, count) => {
      expect(await getDates([
        [`DTSTART;TZID=${tzid}:20261109T210000`, `RRULE:FREQ=DAILY;UNTIL=${until}`],
      ], octoberToNovember, EASTERN_VTIMEZONE)).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-10T21:00:00-05:00',
        '2026-11-11T21:00:00-05:00',
      ].slice(0, count))
    })

    it.each([
      ['in one property', ['EXDATE;TZID=America/New_York:20261110T210000,20261112T210000']],
      ['in two', ['EXDATE;TZID=America/New_York:20261110T210000', 'EXDATE;TZID=America/New_York:20261112T210000']],
      ['in UTC', ['EXDATE:20261111T020000Z,20261113T020000Z']],
      ['without a time', ['EXDATE;VALUE=DATE:20261110,20261112']],
      ['with others that match nothing', [
        'EXDATE;TZID=America/New_York:20261109T090000,20261109T100000,20261109T110000,20261110T210000,20261112T210000',
      ]],
    ])('leaves out the dates of EXDATEs %s', async (_desc, lines) => {
      expect(await getDates([
        ['DTSTART;TZID=America/New_York:20261109T210000', 'RRULE:FREQ=DAILY;COUNT=5', ...lines],
      ])).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-11T21:00:00-05:00',
        '2026-11-13T21:00:00-05:00',
      ])
    })

    it('leaves out the EXDATEs of an all-day event', async () => {
      expect(await getDates([
        ['DTSTART;VALUE=DATE:20261109', 'RRULE:FREQ=DAILY;COUNT=4', 'EXDATE;VALUE=DATE:20261110,20261111'],
      ])).toEqual(['2026-11-09', '2026-11-12'])
    })

    it('adds RDATEs to the start when there\'s no rule', async () => {
      expect(await getDates([
        ['DTSTART;TZID=America/New_York:20261109T210000', 'RDATE;TZID=America/New_York:20261112T210000,20261111T210000'],
      ])).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-11T21:00:00-05:00',
        '2026-11-12T21:00:00-05:00',
      ])
    })

    it('adds RDATEs, each in its own time zone', async () => {
      expect(await getDates([[
        'DTSTART;TZID=America/New_York:20261109T210000',
        'RRULE:FREQ=DAILY;COUNT=2',
        'RDATE;TZID=America/Los_Angeles:20261112T210000',
        'RDATE:20261111T020000Z', // the same moment as the second
      ]])).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-10T21:00:00-05:00',
        '2026-11-13T00:00:00-05:00',
      ])
    })

    it.each([
      ['America/New_York'],
      ['Eastern Standard Time'],
    ])('repeats by the hour without doubles when daylight saving skips an hour in %s', async (tzid) => {
      expect(await getDates([
        [`DTSTART;TZID=${tzid}:20260308T010000`, 'RRULE:FREQ=MINUTELY;INTERVAL=30;COUNT=8'],
      ], { ...octoberToNovember, initialDate: '2026-03-01' }, EASTERN_VTIMEZONE)).toEqual([
        '2026-03-08T01:00:00-05:00',
        '2026-03-08T01:30:00-05:00',
        '2026-03-08T03:00:00-04:00',
        '2026-03-08T03:30:00-04:00',
        '2026-03-08T04:00:00-04:00',
        '2026-03-08T04:30:00-04:00',
      ])
    })

    // the clocks go back an hour on Nov 1
    it.each([
      ['hours of a DURATION', ['DURATION:PT8H'], '05:00:00-05:00'],
      ['days of a DURATION', ['DURATION:P1D'], '22:00:00-05:00'],
      ['days and hours of a DURATION', ['DURATION:P1DT1H'], '23:00:00-05:00'],
      ['DTEND', ['DTEND;TZID=America/New_York:20261101T060000'], '06:00:00-05:00'],
      ['DTEND in UTC', ['DTEND:20261101T110000Z'], '06:00:00-05:00'],
    ])('ends an event that daylight saving changes during, with %s', async (_desc, lines, endTime) => {
      expect(await getDates([
        ['DTSTART;TZID=America/New_York:20261031T220000', ...lines],
      ])).toEqual([`2026-10-31T22:00:00-04:00 to 2026-11-01T${endTime}`])
    })

    it.each([
      ['a DURATION', 'DURATION:PT8H'],
      ['the first one\'s DTEND', 'DTEND;TZID=America/New_York:20261031T060000'],
    ])('gives each occurrence the real length of %s', async (_desc, line) => {
      expect(await getDates([
        ['DTSTART;TZID=America/New_York:20261030T220000', 'RRULE:FREQ=DAILY;COUNT=3', line],
      ], { ...octoberToNovember, initialView: 'dayGridWeek' })).toEqual([
        '2026-10-30T22:00:00-04:00 to 2026-10-31T06:00:00-04:00',
        '2026-10-31T22:00:00-04:00 to 2026-11-01T05:00:00-05:00',
        '2026-11-01T22:00:00-05:00 to 2026-11-02T06:00:00-05:00',
      ])
    })

    // "the same exact duration will apply to all the members" (RFC 5545, 3.8.5.3)
    it('gives later occurrences the real length of a first one that daylight saving changed during', async () => {
      expect(await getDates([[
        'DTSTART;TZID=America/New_York:20261031T220000',
        'DTEND;TZID=America/New_York:20261101T060000',
        'RRULE:FREQ=DAILY;COUNT=2',
      ]])).toEqual([
        '2026-10-31T22:00:00-04:00 to 2026-11-01T06:00:00-05:00',
        '2026-11-01T22:00:00-05:00 to 2026-11-02T07:00:00-05:00',
      ])
    })

    it.each([
      ['in its time zone', 'RECURRENCE-ID;TZID=America/New_York:20261110T210000'],
      ['in another', 'RECURRENCE-ID;TZID=America/Los_Angeles:20261110T180000'],
      ['in UTC', 'RECURRENCE-ID:20261111T020000Z'],
    ])('replaces an occurrence by a RECURRENCE-ID %s, only of the event with the same UID', async (_desc, line) => {
      const rule = ['DTSTART;TZID=America/New_York:20261109T210000', 'RRULE:FREQ=DAILY;COUNT=2']
      expect(await getDates([
        ['UID:a', ...rule],
        ['UID:b', ...rule],
        ['UID:a', 'DTSTART;TZID=America/New_York:20261110T220000', line],
      ])).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-10T22:00:00-05:00',
        '2026-11-09T21:00:00-05:00',
        '2026-11-10T21:00:00-05:00',
      ])
    })

    it('shows an occurrence that was moved into the view', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART;TZID=America/New_York:20261109T210000', 'RRULE:FREQ=YEARLY;COUNT=3'],
        ['UID:a', 'DTSTART;TZID=America/New_York:20261120T210000', 'RECURRENCE-ID:20271110T020000Z'],
      ])).toEqual([
        '2026-11-09T21:00:00-05:00',
        '2026-11-20T21:00:00-05:00',
      ])
    })

    it('changes an occurrence and all that follow', async () => {
      expect(await getDates([
        [
          'UID:a',
          'DTSTART;TZID=America/New_York:20261030T210000',
          'DTEND;TZID=America/New_York:20261030T220000',
          'RRULE:FREQ=WEEKLY;COUNT=4',
        ],
        [
          'UID:a',
          'DTSTART;TZID=America/New_York:20261113T200000',
          'DTEND;TZID=America/New_York:20261113T203000',
          'RECURRENCE-ID;RANGE=THISANDFUTURE;TZID=America/New_York:20261113T210000',
        ],
      ])).toEqual([
        '2026-11-06T21:00:00-05:00 to 2026-11-06T22:00:00-05:00',
        '2026-11-13T20:00:00-05:00 to 2026-11-13T20:30:00-05:00',
        '2026-11-20T20:00:00-05:00 to 2026-11-20T20:30:00-05:00',
      ])
    })

    it('moves all that follow on the clock, also when the exception\'s dates are in UTC', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART;TZID=America/New_York:20261031T090000', 'RRULE:FREQ=DAILY;COUNT=3'],
        ['UID:a', 'DTSTART:20261031T140000Z', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261031T130000Z'],
      ])).toEqual([
        '2026-10-31T10:00:00-04:00',
        '2026-11-01T10:00:00-05:00',
        '2026-11-02T10:00:00-05:00',
      ])
    })

    it('moves all that follow to the right reading when the exception in UTC is right after a clock change', async () => {
      expect(await getDates([ // 04:00 to 03:30, half an hour after the skipped hour
        ['UID:a', 'DTSTART;TZID=Europe/Berlin:20260328T040000', 'RRULE:FREQ=DAILY;COUNT=3'],
        ['UID:a', 'DTSTART:20260329T013000Z', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20260329T020000Z'],
      ], { initialDate: '2026-03-28', timeZone: 'Europe/Berlin' })).toEqual([
        '2026-03-28T04:00:00+01:00',
        '2026-03-29T03:30:00+02:00',
        '2026-03-30T03:30:00+02:00',
      ])
      fetchMock.restore()
      expect(await getDates([ // 01:45 to the second 01:30
        ['UID:a', 'DTSTART;TZID=America/New_York:20261031T014500', 'RRULE:FREQ=DAILY;COUNT=3'],
        ['UID:a', 'DTSTART:20261101T063000Z', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261101T054500Z'],
      ])).toEqual([
        '2026-10-31T01:45:00-04:00',
        '2026-11-01T01:30:00-05:00',
        '2026-11-02T01:30:00-05:00',
      ])
    })

    it('moves all that follow of an all-day event', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART;VALUE=DATE:20261102', 'RRULE:FREQ=WEEKLY;COUNT=3'],
        ['UID:a', 'DTSTART;VALUE=DATE:20261111', 'RECURRENCE-ID;VALUE=DATE;RANGE=THISANDFUTURE:20261109'],
      ])).toEqual(['2026-11-02', '2026-11-11', '2026-11-18'])
    })

    it('doesn\'t move the occurrences before', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART;TZID=America/New_York:20261102T090000', 'RRULE:FREQ=HOURLY;COUNT=4'],
        [
          'UID:a',
          'DTSTART;TZID=America/New_York:20261102T113000',
          'RECURRENCE-ID;RANGE=THISANDFUTURE;TZID=America/New_York:20261102T110000',
        ],
      ])).toEqual(['09:00', '10:00', '11:30', '12:30'].map((time) => `2026-11-02T${time}:00-05:00`))
    })

    it.each([
      ['all-day to timed', ['DTSTART;VALUE=DATE:20261101'], [
        'DTSTART:20261102T150000Z', 'DTEND:20261102T160000Z', 'RECURRENCE-ID;VALUE=DATE;RANGE=THISANDFUTURE:20261102',
      ], [
        '2026-11-01',
        '2026-11-02T10:00:00-05:00 to 2026-11-02T11:00:00-05:00',
        '2026-11-03T10:00:00-05:00 to 2026-11-03T11:00:00-05:00',
      ]],
      ['timed to all-day', ['DTSTART;TZID=America/New_York:20261101T210000'], [
        'DTSTART;VALUE=DATE:20261103', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261103T020000Z',
      ], ['2026-11-01T21:00:00-05:00', '2026-11-03', '2026-11-04']],
    ])('changes all that follow from %s', async (_desc, lines, exceptionLines, expected) => {
      expect(await getDates([
        ['UID:a', ...lines, 'RRULE:FREQ=DAILY;COUNT=3'],
        ['UID:a', ...exceptionLines],
      ])).toEqual(expected)
    })

    it('moves an RDATE that has its own length with all that follow', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART:20261102T140000Z', 'RRULE:FREQ=DAILY;COUNT=1', 'RDATE;VALUE=PERIOD:20261104T140000Z/PT2H'],
        ['UID:a', 'DTSTART:20261102T150000Z', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261102T140000Z'],
      ])).toEqual(['2026-11-02T10:00:00-05:00', '2026-11-04T10:00:00-05:00 to 2026-11-04T12:00:00-05:00'])
    })

    it('shows an occurrence that an exception to all that follow moves into the view', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART:20261105T150000Z', 'RRULE:FREQ=WEEKLY;COUNT=5'],
        ['UID:a', 'DTSTART:20261109T150000Z', 'RECURRENCE-ID;RANGE=THISANDFUTURE:20261112T150000Z'],
      ], { ...octoberToNovember, initialView: 'dayGridDay', initialDate: '2026-11-16' })).toEqual([
        '2026-11-16T10:00:00-05:00',
      ])
    })

    it.each([
      ['a timed occurrence with an all-day event', [
        'DTSTART;TZID=America/New_York:20261109T210000', 'RRULE:FREQ=DAILY;COUNT=2',
      ], [
        'DTSTART;VALUE=DATE:20261112', 'RECURRENCE-ID;TZID=America/New_York:20261110T210000',
      ], ['2026-11-09T21:00:00-05:00', '2026-11-12']],
      ['an all-day occurrence with a timed event', [
        'DTSTART;VALUE=DATE:20261109', 'RRULE:FREQ=DAILY;COUNT=2',
      ], [
        'DTSTART;TZID=America/New_York:20261112T210000', 'RECURRENCE-ID;VALUE=DATE:20261110',
      ], ['2026-11-09', '2026-11-12T21:00:00-05:00']],
    ])('replaces %s', async (_desc, lines, exceptionLines, expected) => {
      expect(await getDates([['UID:a', ...lines], ['UID:a', ...exceptionLines]])).toEqual(expected)
    })

    describe.each<[string, string[]]>([
      ['with no rule', []],
      ['with a rule', ['RRULE:FREQ=DAILY;COUNT=1']],
    ])('%s', (_desc, rule) => {
      it.each([
        ['a duration', 'RDATE;VALUE=PERIOD:20261103T140000Z/PT2H'],
        ['an end', 'RDATE;TZID=America/New_York;VALUE=PERIOD:20261103T090000/20261103T110000'],
      ])('adds an RDATE that has its own length, as %s', async (_lengthDesc, line) => {
        expect(await getDates([
          ['DTSTART:20261102T140000Z', 'DTEND:20261102T150000Z', ...rule, line],
        ])).toEqual([
          '2026-11-02T09:00:00-05:00 to 2026-11-02T10:00:00-05:00',
          '2026-11-03T09:00:00-05:00 to 2026-11-03T11:00:00-05:00',
        ])
      })

      it.each([
        ['2026-11-03', '2026-11-03T09:00:00-05:00'],
        ['2026-12-03', '2026-12-03T09:00:00-05:00'],
      ])('shows an RDATE before the start, on %s', async (initialDate, expected) => {
        expect(await getDates([
          ['DTSTART:20261203T140000Z', ...rule, 'RDATE:20261103T140000Z'],
        ], { ...octoberToNovember, initialView: 'dayGridDay', initialDate })).toEqual([expected])
      })
    })

    it.each([
      ['an invalid EXDATE', ['DTSTART:20261109T210000Z', 'RRULE:FREQ=DAILY;COUNT=2', 'EXDATE:nonsense']],
      ['no DTSTART', ['SUMMARY:bad']],
      ['no DTSTART, but a rule', ['RRULE:FREQ=DAILY;COUNT=2']],
      ['an invalid DURATION', ['DTSTART:20261109T210000Z', 'DURATION:nonsense']],
      ['a rule that never happens', ['DTSTART:20261109T210000Z', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=31']],
    ])('still shows the other events when one has %s', async (_desc, lines) => {
      expect(await getDates([
        lines,
        ['DTSTART:20261110T210000Z'],
      ])).toEqual(['2026-11-10T16:00:00-05:00'])
    })

    it.each([
      ['a daily event', 'DTSTART;TZID=America/New_York:19960101T090000', 'RRULE:FREQ=DAILY'],
      ['one with a COUNT', 'DTSTART;TZID=America/New_York:19960101T090000', 'RRULE:FREQ=DAILY;COUNT=20000'],
      ['an all-day event', 'DTSTART;VALUE=DATE:19960101', 'RRULE:FREQ=DAILY'],
    ])('shows each occurrence of %s that started decades ago', async (_desc, ...lines) => {
      const dates = await getDates([lines], { ...octoberToNovember, initialView: 'dayGridWeek' })
      const days = dates.map((date) => date.slice(0, 10))

      for (let day = 1; day <= 7; day += 1) {
        expect(days.filter((someDay) => someDay === `2026-11-0${day}`)).toHaveLength(1)
      }
    })

    it('shows an occurrence decades after the start that lasts into the view', async () => {
      expect(await getDates([
        ['DTSTART:20001020T140000Z', 'DTEND:20001105T140000Z', 'RRULE:FREQ=YEARLY'],
      ], { ...octoberToNovember, initialView: 'dayGridDay', initialDate: '2026-11-03' })).toEqual([
        '2026-10-20T10:00:00-04:00 to 2026-11-05T09:00:00-05:00',
      ])
    })

    it('moves an occurrence from decades ago into the view', async () => {
      expect(await getDates([
        ['UID:a', 'DTSTART:20000101T140000Z', 'RRULE:FREQ=DAILY;COUNT=2000'],
        ['UID:a', 'DTSTART:20261110T140000Z', 'RECURRENCE-ID:20000105T140000Z'],
      ])).toEqual(['2026-11-10T09:00:00-05:00'])
    })

    it('shows an occurrence that its time zone makes days longer than the first', async () => {
      const offsets = [['20180101', '-1200', '-1200'], ['20200110', '-1200', '+1400'], ['20210110', '+1400', '-1200']]
      const zone = offsets.flatMap(([start, from, to]) => [
        'BEGIN:STANDARD', `DTSTART:${start}T000000`, `TZOFFSETFROM:${from}`, `TZOFFSETTO:${to}`, 'END:STANDARD',
      ])
      expect(await getDates(
        [['DTSTART;TZID=Mine:20200101T140000', 'DURATION:P20D', 'RRULE:FREQ=YEARLY;COUNT=2']],
        { initialView: 'dayGridDay', initialDate: '2021-01-22', timeZone: 'UTC' },
        ['BEGIN:VTIMEZONE', 'TZID:Mine', ...zone, 'END:VTIMEZONE'],
      )).toEqual(['2021-01-01T00:00:00Z to 2021-01-22T02:00:00Z'])
    })

    it.each([
      ['an offset', ['TZOFFSETTO;VALUE=TEXT:oops']],
      ['a rule', ['TZOFFSETTO:+0100', 'RRULE:FREQ=WEEKLY;BYYEARDAY=1']],
    ])('ignores an exception in a time zone with %s that\'s invalid', async (_desc, lines) => {
      expect(await getDates(
        [
          ['UID:a', 'DTSTART:20261109T140000Z', 'RRULE:FREQ=DAILY;COUNT=3'],
          ['UID:a', 'DTSTART:20261111T180000Z', 'RECURRENCE-ID;TZID=Mine:20261111T140000'],
        ],
        octoberToNovember,
        [
          'BEGIN:VTIMEZONE', 'TZID:Mine', 'BEGIN:STANDARD', 'DTSTART:20000101T000000', 'TZOFFSETFROM:+0000',
          ...lines, 'END:STANDARD', 'END:VTIMEZONE',
        ],
      )).toEqual(['2026-11-09T09:00:00-05:00', '2026-11-10T09:00:00-05:00', '2026-11-11T09:00:00-05:00'])
    })

    it('can exclude hundreds of occurrences', async () => {
      const dates = Array.from({ length: 620 }, (_, i) => (
        `EXDATE:${new Date(Date.UTC(2025, 2, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '')}T140000Z`
      ))
      expect(await getDates([
        ['DTSTART:20250301T140000Z', 'RRULE:FREQ=DAILY;COUNT=622', ...dates],
      ])).toEqual(['2026-11-11T09:00:00-05:00', '2026-11-12T09:00:00-05:00'])
    })

    it.each([
      ['DURATION', ['DURATION:nonsense', 'RECURRENCE-ID:20261110T210000Z']],
      ['RECURRENCE-ID', ['RECURRENCE-ID:nonsense']],
    ])('keeps the original occurrence when its exception has an invalid %s', async (_desc, lines) => {
      expect(await getDates([
        ['UID:a', 'DTSTART:20261109T210000Z', 'RRULE:FREQ=DAILY;COUNT=2'],
        ['UID:a', 'DTSTART:20261112T210000Z', ...lines],
      ])).toEqual(['2026-11-09T16:00:00-05:00', '2026-11-10T16:00:00-05:00'])
    })
  })

  describe('fetching', () => {
    it('doesn\'t request the feed again when navigating', async () => {
      const calendar = await loadFeed(recurringWeekly)
      expect(calendar.getEvents()[0].startStr).toBe('2019-04-01T15:30:00Z')

      const loaded = whenLoaded(calendar)
      calendar.next()
      await loaded

      expect(fetchMock.calls()).toHaveLength(1)
      // May's view, expanded from the already-fetched feed
      expect(calendar.getEvents().map((event) => event.startStr)).toEqual([
        '2019-04-29T15:30:00Z',
        '2019-05-06T15:30:00Z',
        '2019-05-13T15:30:00Z',
        '2019-05-20T15:30:00Z',
        '2019-05-27T15:30:00Z',
        '2019-06-03T15:30:00Z',
      ])
    })

    it('doesn\'t request the feed again after an equal source was given again', async () => {
      mockFeed(recurringWeekly)
      const buildSources = (title: string) => [
        { id: 'feed', url: FEED_URL, format: 'ics' },
        { id: 'list', events: [{ title, start: '2019-04-10' }] },
      ]
      const calendar = initCalendar({ ...options, eventSources: buildSources('one') })
      await whenLoaded(calendar)

      calendar.setOption('eventSources', buildSources('two'))
      const loaded = whenLoaded(calendar)
      calendar.next()
      await loaded

      expect(fetchMock.calls()).toHaveLength(1)
    })

    it('requests the feed again on refetchEvents, replacing the events with the new data', async () => {
      const feeds = [oneHourMeeting, allDayEvent] // the feed changes between requests
      let requestCount = 0
      fetchMock.get(/my-feed\.ics/, () => ({
        headers: { 'content-type': 'text/calendar' },
        body: feeds[requestCount++],
      }))
      const calendar = initCalendar({ ...options, events: { url: FEED_URL, format: 'ics' } })
      await whenLoaded(calendar)
      expect(fetchMock.calls()).toHaveLength(1)
      expect(getEventSummaries(calendar)).toEqual([
        ['Hour long meeting', '2019-04-15T09:30:00Z', '2019-04-15T10:30:00Z', false],
      ])
      expect(getEventTitles(getEventEls(calendar.el))).toEqual(['Hour long meeting'])

      const loaded = whenLoaded(calendar)
      calendar.refetchEvents()
      await loaded

      expect(fetchMock.calls()).toHaveLength(2)
      expect(getEventSummaries(calendar)).toEqual([
        ['First conference', '2019-04-15', null, true],
      ])
      expect(getEventTitles(getEventEls(calendar.el))).toEqual(['First conference'])
    })
  })
})
