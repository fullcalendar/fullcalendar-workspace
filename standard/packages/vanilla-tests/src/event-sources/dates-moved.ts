import { describe, expect, it, vi } from 'vitest'
import { Calendar, CalendarOptions, EventInput } from 'fullcalendar'
import rrulePlugin from '@fullcalendar/rrule'
import { initCalendar } from '../lib/calendar'
import { getEventEls } from '../lib/models/events'
import { waitForSettle } from '../lib/settle'

const options: CalendarOptions = {
  initialView: 'dayGrid',
  initialDate: '2026-06-01',
  dayCount: 3,
  timeZone: 'UTC',
  eventContent: ({ event }) => event.startStr.slice(5, 10),
  eventSourceFailure() {},
}
const meeting = { startTime: '09:00', title: 'meeting' }

async function drawn(calendar: Calendar) {
  await waitForSettle()
  return getEventEls(calendar.el).map((el) => el.textContent).sort()
}

describe('moving the active dates', () => {
  it.each([true, false])('asks only for missing dates (lazyFetching %s)', async (lazyFetching) => {
    const ends: string[] = []
    const calendar = initCalendar({
      ...options, lazyFetching,
      eventSources: [[meeting], (info, accept) => {
        ends.push(info.endStr.slice(5, 10))
        accept([])
      }],
    })
    calendar.setOption('selectable', true)
    calendar.setOption('dayCount', 2)
    calendar.setOption('dayCount', 3)
    expect(ends).toEqual(lazyFetching ? ['06-04'] : ['06-04', '06-03', '06-04'])
    calendar.setOption('dayCount', 5)
    expect(ends.at(-1)).toBe('06-06')
    expect(await drawn(calendar)).toEqual(['06-01', '06-02', '06-03', '06-04', '06-05'])
  })

  it('keeps edits through shrinking and growing, then resets them on navigation', () => {
    const calendar = initCalendar({ ...options, events: [meeting] })
    calendar.getEvents()[2].moveDates({ hours: 2 })
    calendar.setOption('dayCount', 2)
    calendar.setOption('dayCount', 4)
    expect(calendar.getEvents().map((event) => event.start!.getUTCHours()).sort()).toEqual([11, 9, 9, 9])
    calendar.gotoDate('2026-06-02')
    expect(calendar.getEvents().every((event) => event.start!.getUTCHours() === 9)).toBe(true)
  })

  it.each([true, false])('ignores an answer between two setters (lazyFetching %s)', (lazyFetching) => {
    let calendar: Calendar
    const loading = vi.fn()
    let calls = 0
    calendar = initCalendar({
      ...options, lazyFetching, loading,
      events(_info, accept) {
        if (++calls === 2) {
          calendar.setOption('dayCount', 5)
          accept([{ title: 'stale', start: '2026-06-01' }])
          calendar.setOption('dayCount', 3)
        } else {
          accept([])
        }
      },
    })
    loading.mockClear()
    calendar.refetchEvents()
    expect(calls).toBe(3)
    expect(calendar.getEvents()).toEqual([])
    expect(loading.mock.calls).toEqual([[true], [false]])
  })

  it('retries after failure on the next move, even inside the failed range', () => {
    const events = vi.fn((_info, _accept, reject) => reject(new Error('offline')))
    const calendar = initCalendar({ ...options, events })
    calendar.setOption('selectable', true)
    expect(events).toHaveBeenCalledTimes(1)
    calendar.setOption('dayCount', 2)
    expect(events).toHaveBeenCalledTimes(2)
    calendar.gotoDate('2026-06-01')
    expect(events).toHaveBeenCalledTimes(3)
  })

  it('only installs the last source queued by an option change', () => {
    const other = vi.fn((_info, accept) => accept([]))
    let calendar: Calendar
    let calls = 0
    const events = (_info, accept) => {
      if (++calls === 2) {
        calendar.setOption('events', other)
        calendar.setOption('events', events)
      }
      accept([])
    }
    calendar = initCalendar({ ...options, events })
    calendar.refetchEvents()
    calendar.next()
    expect(other).not.toHaveBeenCalled()
    expect(calls).toBe(3)
    expect(calendar.getEventSources()).toHaveLength(1)
  })

  for (const progressiveEventRendering of [false, true]) {
    describe('progressive rendering ' + progressiveEventRendering, () => {
      it.each([
        { via: 'back', dates: ['05-31', '06-01', '06-02'] },
        { via: 'return', dates: ['06-01', '06-02', '06-03'] },
        { via: 'rrule', dates: ['06-04', '06-05', '06-06'] },
      ])('keeps edge meetings during navigation ($via)', async ({ via, dates }) => {
        let finish: (fail: boolean) => void
        const rule: EventInput = via === 'rrule'
          ? { rrule: 'DTSTART:20260501T090000Z\nRRULE:FREQ=DAILY' }
          : meeting
        const calendar = initCalendar({
          ...options, plugins: [rrulePlugin], progressiveEventRendering,
          eventSources: [[rule], (_info, accept, reject) => {
            finish = (fail) => fail ? reject(new Error('offline')) : accept([])
          }],
        })
        finish!(false)
        for (const fail of [true, false]) {
          if (via === 'return') {
            calendar.gotoDate('2026-06-02')
            finish!(false)
          }
          calendar.gotoDate('2026-' + dates[0])
          expect(await drawn(calendar)).toEqual(via === 'rrule' && !progressiveEventRendering ? ['06-04'] : dates)
          finish!(fail)
          expect(await drawn(calendar)).toEqual(dates)
          calendar.gotoDate('2026-06-01')
          finish!(false)
        }
      })
    })
  }
})

it.each(['navigation', 'option'])('expands a late range-independent response after %s', async (move) => {
  let answer: () => void
  const calendar = initCalendar({
    ...options,
    plugins: [{
      name: 'slow-static',
      eventSourceDefs: [{
        ignoreRange: true,
        parseMeta: (raw) => raw.id === 'static' ? true : null,
        fetch(_arg, accept) {
          answer = () => accept({ rawEvents: [meeting] })
        },
      }],
    }],
    eventSources: [{ id: 'static' }],
  })
  if (move === 'navigation') {
    calendar.gotoDate('2026-06-04')
  } else {
    calendar.setOption('dayCount', 5)
  }
  answer!()
  expect(await drawn(calendar)).toEqual(move === 'navigation'
    ? ['06-04', '06-05', '06-06']
    : ['06-01', '06-02', '06-03', '06-04', '06-05'])
})

it('uses the last views map, including its fetch range', async () => {
  const requests: string[] = []
  const calendar = initCalendar({
    ...options, views: { dayGrid: { dayCount: 2 } },
    events(info, accept) {
      requests.push(info.endStr.slice(5, 10))
      accept([meeting])
    },
  })
  calendar.setOption('views', { dayGrid: { dayCount: 5 } })
  expect(requests).toEqual(['06-03', '06-06'])
  expect(await drawn(calendar)).toEqual(['06-01', '06-02', '06-03', '06-04', '06-05'])
})

it('keeps a moved occurrence without duplicating it during a pending request', async () => {
  let answer: () => void
  const calendar = initCalendar({
    ...options,
    eventSources: [[meeting], (_info, accept) => { answer = () => accept([]) }],
  })
  answer!()
  calendar.getEvents()[1].setStart('2026-06-10T11:00')
  calendar.gotoDate('2026-06-10')
  expect(await drawn(calendar)).toEqual(['06-10'])
  answer!()
  expect(await drawn(calendar)).toEqual(['06-10', '06-11', '06-12'])
})

describe('the last settled display range during a wait', () => {
  const base = {
    ...options, dayCount: undefined, visibleRange: { start: '2026-06-01', end: '2026-06-04' },
  }

  it.each([
    [0, true], [0, false], [1, true], [1, false],
  ] as const)('keeps shifted week edges from firstDay %i (lazy %s)', async (firstDay, lazyFetching) => {
    let answer: () => void
    const calendar = initCalendar({
      ...options, initialView: 'dayGridWeek', initialDate: '2026-06-10', dayCount: undefined,
      firstDay, lazyFetching, plugins: [rrulePlugin],
      eventSources: [
        [firstDay ? { rrule: 'DTSTART;VALUE=DATE:20260501\nRRULE:FREQ=DAILY' } : meeting],
        (_info, accept) => { answer = () => accept([]) },
      ],
    })
    answer!()
    calendar.setOption('firstDay', 1 - firstDay)
    answer!()
    if (firstDay) {
      calendar.next()
      expect(await drawn(calendar)).toEqual(['06-14', '06-15'])
    } else {
      calendar.prev()
      expect(await drawn(calendar)).toEqual(['06-06', '06-07'])
    }
  })

  it.each(['shrink', 'shrink then refetch', 'shrink then edit', 'shrink then rebuild', 'shrink while fetching', 'shrink without lazy fetching'])(
    'retains wide occurrences after %s and a pending move', async (via) => {
      let answer: () => void
      const calendar = initCalendar({
        ...options, plugins: [rrulePlugin], lazyFetching: via !== 'shrink without lazy fetching',
        eventSources: [
          [{ rrule: 'DTSTART;VALUE=DATE:20260501\nRRULE:FREQ=DAILY' }],
          (_info, accept) => { answer = () => accept([]) },
        ],
      })
      answer!()
      if (via === 'shrink while fetching') {
        calendar.refetchEvents()
      }
      calendar.setOption('dayCount', 2)
      if (via === 'shrink then edit') {
        calendar.addEvent({ start: '2026-09-01' })
      } else if (via === 'shrink then rebuild') {
        calendar.setOption('firstDay', 1)
      } else if (via !== 'shrink') {
        if (via === 'shrink then refetch') {
          calendar.refetchEvents()
        }
        answer!()
      }
      calendar.gotoDate('2026-06-04')
      expect(await drawn(calendar)).toEqual(['06-04'])
    },
  )

  it.each(['zone', 'refetch then zone', 'option'])('keeps edge days after %s', async (via) => {
    let answer: () => void
    const calendar = initCalendar({
      ...(via === 'option' ? base : options),
      plugins: [rrulePlugin],
      eventSources: [
        [meeting],
        (_info, accept) => { answer = () => accept([]) },
      ],
    })
    answer!()
    if (via === 'option') {
      calendar.setOption('visibleRange', { start: '2026-06-03', end: '2026-06-06' })
      calendar.setOption('visibleRange', { start: '2026-05-31', end: '2026-06-03' })
    } else {
      if (via === 'refetch then zone') {
        calendar.refetchEvents()
      }
      calendar.setOption('timeZone', 'Europe/London')
      calendar.gotoDate('2026-05-31')
    }
    expect(await drawn(calendar)).toEqual(['05-31', '06-01', '06-02'])
  })

  it.each([true, false])('retains earlier visits by option while pending, then settles (failure %s)', async (fail) => {
    let finish: (fail: boolean) => void
    const calendar = initCalendar({
      ...base,
      eventSources: [[meeting], (_info, accept, reject) => {
        finish = (failed) => failed ? reject(new Error('offline')) : accept([])
      }],
    })
    finish!(false)
    for (const [index, month] of ['07', '08', '07'].entries()) {
      calendar.setOption('visibleRange', { start: '2026-' + month + '-01', end: '2026-' + month + '-04' })
      const days = ['01', '02', '03'].map((d) => month + '-' + d)
      const returning = index === 2
      expect(calendar.getEvents()).toHaveLength(returning ? 9 : 6 + index * 3)
      expect(await drawn(calendar)).toEqual(returning ? days : [])
      finish!(fail)
      expect(await drawn(calendar)).toEqual(days)
    }
  })
})

it.each([true, false])('retries a failed catch-up on a later drain (stale reply %s)', (stale) => {
  let calendar: Calendar
  let fail = true
  const loading = vi.fn()
  const requests: string[] = []
  calendar = initCalendar({
    ...options, loading,
    plugins: [{
      name: 'throw-once',
      reducers: [(_state, action) => {
        if (action.type === 'IDLE' && action.datesMoved && fail) {
          fail = false
          throw new Error('catch-up')
        }
        return {}
      }],
    }],
    events(info, accept) {
      requests.push(info.endStr.slice(5, 10))
      if (stale && requests.length === 2) {
        calendar.setOption('dayCount', 5)
      }
      accept([])
    },
  })
  loading.mockClear()
  expect(() => stale ? calendar.refetchEvents() : calendar.setOption('dayCount', 5)).toThrow('catch-up')
  calendar.setOption('selectable', true)
  expect(requests.at(-1)).toBe('06-06')
  expect(loading.mock.calls).toEqual([[true], [false]])
})

it('preserves a named reset when a second option supersedes its source actions', () => {
  const events = [{ title: 'old', start: '2026-06-01' }]
  let calendar: Calendar
  const trigger = (_info, accept) => {
    if (calendar) {
      events[0].title = 'edited'
      calendar.resetOptions({ events }, ['events'])
      calendar.setOption('eventSources', [[{ title: 'more', start: '2026-06-01' }]])
    }
    accept([])
  }
  calendar = initCalendar({ ...options, events, eventSources: [trigger] })
  calendar.refetchEvents()
  expect(calendar.getEvents().map((event) => event.title).sort()).toEqual(['edited', 'more'])
})
