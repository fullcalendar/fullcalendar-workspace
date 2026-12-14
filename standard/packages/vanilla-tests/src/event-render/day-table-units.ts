import { describe, expect, it } from 'vitest'
import {
  createEventRangeReuse, buildDaySeries, buildDayGridRanges, buildDayGridModel,
  sliceDayTableEvents, sliceEventStore, sliceRangeToCoords, sliceDayTableNowIndicator,
  DAY_GRID_LANE, TIME_GRID_ALL_DAY_LANE, TIME_GRID_TIMED_LANE, createDuration, buildSectionEventUiBases,
  dayOfWeek, markerKey, addMs, addDays, type DateRange, type PlainMs,
} from 'fullcalendar/protected-api'
import { initCalendar } from '../lib/calendar'

/*
Unit specs for the day-table pipeline's pure parts (planning/phase-7b-day-table-plan.md, section 4.2,
"Pure-function unit specs"). Written against the new functions, not characterization: the view-level
specs (day-table-slicing, day-table-identity, premium's vresource-*) lock today's behavior.
A browser spec, not a *.unit.ts one: it goes through the built protected-api, which needs Preact or
React, and the sliceDayTableEvents specs read a rendered calendar's data
*/
describe('day-table units', () => {
  describe('event range reuse', () => {
    const DEF = { defId: 'd0' }
    const INSTANCE = { instanceId: 'i0', defId: 'd0' }
    const BASES = {} as any
    const ZONE = {} as any

    function makeSeg(start = '2024-01-01', fields = {}): any {
      return {
        eventRange: {
          def: DEF,
          instance: INSTANCE,
          ui: {},
          range: { start: utc(start), end: utc('2024-01-02') },
          isStart: true,
          isEnd: true,
          ...fields,
        },
      }
    }

    function reuseOne(reuse, seg, key = '', bases = BASES, uiByKey = {}, zone = ZONE) {
      reuse({ [key]: { fg: [seg], bg: [] } }, bases, uiByKey, zone)
      return seg.eventRange
    }

    it('gives a reslice the previous range when its def, instance, bases, dates and zone match', () => {
      let reuse = createEventRangeReuse()
      let first = reuseOne(reuse, makeSeg())
      let second = reuseOne(reuse, makeSeg())

      expect(second).toBe(first)
    })

    it('keeps a new range when the dates, the bases, the key\'s UI or the zone differ', () => {
      let reuse = createEventRangeReuse()
      let first = reuseOne(reuse, makeSeg())

      expect(reuseOne(reuse, makeSeg('2023-12-31'))).not.toBe(first)

      let byDates = reuseOne(reuse, makeSeg())
      expect(reuseOne(reuse, makeSeg(), '', {})).not.toBe(byDates)

      let byBases = reuseOne(reuse, makeSeg(), 'a')
      expect(reuseOne(reuse, makeSeg(), 'a', BASES, { a: {} })).not.toBe(byBases)

      // a range's times are read on the calendar's clock
      let byUi = reuseOne(reuse, makeSeg(), 'a')
      expect(reuseOne(reuse, makeSeg(), 'a', BASES, {}, {} as any)).not.toBe(byUi)
    })

    it('forgets a range missing from the latest slicing', () => {
      let reuse = createEventRangeReuse()
      let first = reuseOne(reuse, makeSeg())

      reuse({ '': { fg: [], bg: [] } }, BASES, {}, ZONE)

      expect(reuseOne(reuse, makeSeg())).not.toBe(first)
    })

    it('keeps one range per key, shared by its segs', () => {
      let reuse = createEventRangeReuse()
      let segA = makeSeg()
      let segB = makeSeg()

      reuse({ a: { fg: [segA], bg: [] }, b: { fg: [segB], bg: [] } }, BASES, {}, ZONE)

      let segA2 = makeSeg()
      let segA2Piece = { eventRange: segA2.eventRange }
      let segB2 = makeSeg()

      reuse({ a: { fg: [segA2, segA2Piece], bg: [] }, b: { fg: [segB2], bg: [] } }, BASES, {}, ZONE)

      expect(segA2.eventRange).toBe(segA.eventRange)
      expect(segA2Piece.eventRange).toBe(segA.eventRange)
      expect(segB2.eventRange).toBe(segB.eventRange)
      expect(segA.eventRange).not.toBe(segB.eventRange)
    })
  })

  describe('day series', () => {
    // Mon Jan 1 2024 .. Mon Jan 8, Thursday (4) hidden
    const RANGE = { start: utc('2024-01-01'), end: utc('2024-01-08') }
    const HIDE_THURSDAYS = {
      isHidden: (date) => dayOfWeek(date) === 4,
      skip: (date) => date,
      trim: (range) => range,
    }

    it('lists the visible dates', () => {
      let series = buildDaySeries(RANGE, HIDE_THURSDAYS)

      expect(series.cnt).toBe(6)
      expect(series.dates.map((date) => new Date(date).getUTCDate())).toEqual([1, 2, 3, 5, 6, 7])
    })

    it('slices ranges, clamping endpoints on hidden days inward', () => {
      let series = buildDaySeries(RANGE, HIDE_THURSDAYS)
      const cases: [string, string, any][] = [
        ['2024-01-01', '2024-01-02', { start: 0, end: 1, isStart: true, isEnd: true }],
        ['2024-01-02', '2024-01-06', { start: 1, end: 4, isStart: true, isEnd: true }], // across the hidden Thu
        ['2024-01-03', '2024-01-05', { start: 2, end: 3, isStart: true, isEnd: false }], // ends on the hidden Thu
        ['2024-01-04', '2024-01-06', { start: 3, end: 4, isStart: false, isEnd: true }], // starts on it
        ['2024-01-04', '2024-01-05', null], // only the hidden day
        ['2023-12-30', '2024-01-03', { start: 0, end: 2, isStart: false, isEnd: true }], // before the range
        ['2024-01-06', '2024-01-10', { start: 4, end: 6, isStart: true, isEnd: false }], // past it
        ['2024-01-08', '2024-01-09', null],
      ]

      for (let [start, end, expected] of cases) {
        expect(series.sliceRange({ start: utc(start), end: utc(end) }), `${start} - ${end}`)
          .toEqual(expected)
      }
    })

    it('breaks series ranges into rows', () => {
      expect(buildDayGridRanges({ start: 5, end: 9, isStart: true, isEnd: false }, 7)).toEqual([
        { row: 0, start: 5, end: 7, isStart: true, isEnd: false },
        { row: 1, start: 0, end: 2, isStart: false, isEnd: false },
      ])
      expect(buildDayGridRanges({ start: 7, end: 14, isStart: true, isEnd: true }, 7)).toEqual([
        { row: 1, start: 0, end: 7, isStart: true, isEnd: true },
      ])
      expect(buildDayGridRanges(null, 7)).toEqual([])
    })
  })

  describe('sliceDayTableEvents', () => {
    function describeRanges(ranges) {
      return ranges.map((range) => [
        range.def.publicId || range.def.title,
        range.instance ? range.instance.instanceId : null,
        markerKey(range.range.start),
        markerKey(range.range.end),
        range.isStart,
        range.isEnd,
      ])
    }

    // each eventRange once, in order of first appearance
    function rangesOfSegs(segs) {
      let ranges = []
      for (let seg of segs) {
        if (ranges[ranges.length - 1] !== seg.eventRange) {
          ranges.push(seg.eventRange)
        }
      }
      return ranges
    }

    function laneStore(eventStore, lane) {
      let defs = {}
      let instances = {}
      for (let defId in eventStore.defs) {
        let def = eventStore.defs[defId]
        let inLane = lane === 'allDay' ? def.allDay : lane === 'timed' ? (!def.allDay || def.ui.display === 'background' || def.ui.display === 'inverse-background') : true
        if (inLane) {
          defs[defId] = def
        }
      }
      for (let instanceId in eventStore.instances) {
        if (defs[eventStore.instances[instanceId].defId]) {
          instances[instanceId] = eventStore.instances[instanceId]
        }
      }
      return { defs, instances }
    }

    function buildCalendar(view) {
      return initCalendar({
        initialView: view,
        initialDate: '2024-01-17',
        timeZone: 'UTC',
        events: [
          { id: 'single', title: 'Tie', start: '2024-01-17T10:00:00', end: '2024-01-17T11:00:00' },
          { groupId: 'rec', title: 'Tie', startTime: '10:00', endTime: '11:00' },
          { id: 'multi', title: 'Multi', start: '2024-01-15', end: '2024-01-25' },
          { id: 'keyless', title: 'Keyless', start: '2024-01-16T09:00:00', end: '2024-01-16T12:00:00' },
          { id: 'inv0', groupId: 'inv', display: 'inverse-background', start: '2024-01-16', end: '2024-01-17' },
          { id: 'inv1', groupId: 'inv', display: 'inverse-background', start: '2024-01-18T00:00:00', end: '2024-01-18T05:00:00' },
          { id: 'invEmpty', display: 'inverse-background', start: '2025-01-01', end: '2025-01-02' },
          { id: 'bg', display: 'background', start: '2024-01-19', end: '2024-01-20' },
        ],
      })
    }

    const LANES = [
      ['dayGridMonth', DAY_GRID_LANE, null, 'any'],
      ['timeGridWeek', TIME_GRID_ALL_DAY_LANE, null, 'allDay'],
      ['timeGridWeek', TIME_GRID_TIMED_LANE, null, 'timed'],
    ]

    for (let [view, lane, , laneName] of LANES as any[]) {
      it(`matches sliceEventStore on the lane's part of the store, ${view} ${laneName}`, () => {
        let calendar = buildCalendar(view)
        let data = calendar.getCurrentData()
        let { dateProfile, dateEnv } = data
        let model = buildDayGridModel(dateProfile, data.dateProfileGenerator.hiddenDays, dateEnv)
        let nextDayThreshold = laneName === 'timed' ? null : createDuration(data.options.nextDayThreshold)
        let eventStore = data.renderableEventStore
        let res = sliceDayTableEvents(
          eventStore, data.eventUiBases, model.daySeries, model.dayCols, lane, dateProfile, nextDayThreshold, dateEnv.zone,
        )
        let framing = laneName === 'timed'
          ? {
            start: addMs(dateProfile.activeRange.start, dateProfile.slotMinTime.milliseconds),
            end: addMs(dateProfile.activeRange.end, dateProfile.slotMaxTime.milliseconds - 864e5),
          }
          : dateProfile.activeRange
        let oracle = sliceEventStore(
          laneStore(eventStore, laneName), data.eventUiBases, { kind: 'plain', range: framing }, dateEnv.zone, nextDayThreshold,
        )

        expect(describeRanges(rangesOfSegs(res.fg)), 'fg')
          .toEqual(describeRanges(oracle.fg.filter((range) => sliceRangeToCoords(range.range as DateRange, model.daySeries, model.dayCols, lane).length)))
        expect(describeRanges(rangesOfSegs(res.bg)), 'bg')
          .toEqual(describeRanges(oracle.bg.filter((range) => sliceRangeToCoords(range.range as DateRange, model.daySeries, model.dayCols, lane).length)))

        // the single event (parsed first) comes before the recurring instance of the same time
        let tieIds = res.fg.filter((seg) => seg.eventRange.def.title === 'Tie').map((seg) => seg.eventRange.def.publicId)
        if (laneName !== 'allDay') {
          expect(tieIds[0]).toBe('single')
        }
        // the inverse complements come last
        if (res.bg.length) {
          expect(res.bg[res.bg.length - 1].eventRange.instance).toBe(null)
        }
      })
    }
  })

  /*
  A key's bases are the view's one EventUiBases object (the calendar's UI, source UIs by sourceId), plus
  the key's UI as its sectionUi (buildSectionEventUiBases, internal), and compileEventUi looks the layers
  up from each def. They replace the per-def maps that buildEventUiForKey combined and splitIndividualUi
  partitioned by key and lane (both removed, ba62909e3), whose specs asserted that a def's source UI
  reached only the keys and lane the def was in. Now a def keeps its source UI in any key, as a mirror
  dragged into another key does (main's 1aaa96499 and b969d9a25)
  */
  describe('event ui bases', () => {
    it('compiles a key\'s segs from the calendar base, the key\'s ui, and each def\'s source ui', () => {
      let calendar = initCalendar({
        initialView: 'dayGridMonth',
        initialDate: '2024-01-17',
        eventSources: [
          {
            color: 'red',
            className: 'src',
            events: [{ id: 'sourced', start: '2024-01-16' }],
          },
          {
            events: [{ id: 'plain', start: '2024-01-17' }],
          },
        ],
      })
      let data = calendar.getCurrentData()
      let model = buildDayGridModel(data.dateProfile, data.dateProfileGenerator.hiddenDays, data.dateEnv)
      let keyUi = ui({ color: 'blue', className: 'key' })
      let slice = (bases) => sliceDayTableEvents(
        data.renderableEventStore, bases, model.daySeries, model.dayCols, DAY_GRID_LANE, data.dateProfile, createDuration('00:00'),
        data.dateEnv.zone,
      )
      let res = {
        a: slice(buildSectionEventUiBases(data.eventUiBases, undefined)), // without its own ui, the view's bases
        b: slice(buildSectionEventUiBases(data.eventUiBases, keyUi)),
      }
      let describeUis = (segs) => segs.map((seg) => [
        seg.eventRange.def.publicId,
        seg.eventRange.ui.color,
        seg.eventRange.ui.className.split(' ').filter(Boolean).sort(),
      ])

      expect(describeUis(res.a.fg)).toEqual([
        ['sourced', 'red', ['src']],
        ['plain', '', []],
      ])
      // the source's ui is above the key's (a resource's, in resource views)
      expect(describeUis(res.b.fg)).toEqual([
        ['sourced', 'red', ['key', 'src']],
        ['plain', 'blue', ['key']],
      ])
    })
  })

  it('slices the now indicator into the date columns', () => {
    let dates = [utc('2024-01-01'), utc('2024-01-02'), utc('2024-01-03')]
    let model = {
      daySeries: buildDaySeries({ start: dates[0], end: utc('2024-01-04') }, { isHidden: () => false } as any),
      dayCols: dates.map((date) => ({ date, range: { start: date, end: addDays(date, 1) } })),
    }
    let segs = sliceDayTableNowIndicator(
      utc('2024-01-02', '10:00:00'),
      model as any,
      { activeRange: { start: dates[0], end: utc('2024-01-04') } } as any,
      createDuration(0),
    )

    expect(segs.map((seg) => [seg.col, seg.showDot])).toEqual([[1, undefined]])
  })
})

// a marker for a date (and time)
function utc(str: string, time = '00:00:00') {
  return new Date(str + 'T' + time + 'Z').valueOf() as PlainMs
}

function ui(props) {
  return {
    display: null,
    startEditable: null,
    durationEditable: null,
    constraints: [],
    overlap: null,
    allows: [],
    color: '',
    contrastColor: '',
    className: '',
    ...props,
  }
}
