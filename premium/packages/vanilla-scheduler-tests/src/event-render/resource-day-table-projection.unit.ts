import { describe, expect, it } from 'vitest'
import {
  buildDaySeries, createDuration, sliceDayTableNowIndicator, DAY_GRID_LANE, TIME_GRID_TIMED_LANE,
  addDays, markerFromWallClockMs,
} from '@fullcalendar/preact/protected-api'
import {
  computeResourceColRanges,
  expandNowIndicatorSegs,
  indexResourceDayTable,
  projectInteraction,
  projectSegs,
} from '../../../preact-scheduler/src/resource-day-table/projection'

/*
The resource views' columns and the projection of date-coordinate segs onto them (premium
resource-day-table/projection.ts). Was the projection part of standard's day-table-units spec
*/
describe('resource day-table projection', () => {
  const RESOURCES = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c' } } as any

  function buildPlain(rowCount = 1) {
    let dates = [utc('2024-01-01'), utc('2024-01-02'), utc('2024-01-03')]
    let dayCols = dates.map((date, dateI) => ({
      key: String(dateI), date, range: { start: date, end: addDays(date, 1) },
      isMajor: false, isDisabled: false,
    }))
    let daySeries = buildDaySeries({ start: dates[0], end: utc('2024-01-04') }, { isHidden: () => false } as any)
    return { daySeries, dayCols, rowCount, colCount: 3, cellRows: [dayCols], headerDates: dates }
  }

  function col(plain, dateI, resourceId, groupI) {
    return {
      ...plain.dayCols[dateI],
      key: resourceId + dateI,
      dateI,
      resource: resourceId ? RESOURCES[resourceId] : null,
      groupI,
    }
  }

  function index(plain, groups, resourceIds, cellRows?) {
    let cols = [].concat(...groups.map((group) => group.cols))
    return indexResourceDayTable(plain, groups, cellRows || [cols], resourceIds.map((id) => RESOURCES[id]))
  }

  /*
  Three dates. Resources above dates: a owns dates 0 and 2 (date 1 filtered out), b owns 0-2, c
  participates but owns nothing. Plus a placeholder column for date 1 in its own group.
  Column order: a0 a2 | b0 b1 b2 | (placeholder) 1
  */
  function buildModel() {
    let plain = buildPlain()
    return index(plain, [
      { key: 'a', cols: [col(plain, 0, 'a', 0), col(plain, 2, 'a', 0)] },
      { key: 'b', cols: [col(plain, 0, 'b', 1), col(plain, 1, 'b', 1), col(plain, 2, 'b', 1)] },
      { key: '1', cols: [col(plain, 1, '', 2)] },
    ], ['a', 'b', 'c'])
  }

  /*
  The same three dates, dates above resources: a and b under every date.
  Column order: a0 b0 | a1 b1 | a2 b2
  */
  function buildDatesAboveModel() {
    let plain = buildPlain()
    return index(plain, [0, 1, 2].map((dateI) => ({
      key: String(dateI),
      cols: ['a', 'b'].map((resourceId) => col(plain, dateI, resourceId, dateI)),
    })), ['a', 'b'])
  }

  // no resources: every column a placeholder, nothing participates
  function buildResourcelessModel() {
    let plain = buildPlain()
    return index(plain, [{ key: '', cols: [0, 1, 2].map((dateI) => col(plain, dateI, '', 0)) }], [])
  }

  function dayGridSeg(name, start, end) {
    return { row: 0, start, end, isStart: true, isEnd: true, eventRange: { name } } as any
  }

  function summarize(segs) {
    return segs.map((seg) => [seg.eventRange.name, seg.start, seg.end, seg.isStart, seg.isEnd])
  }

  // fg: keyless nowhere. bg: keyless in every column. business hours: keyless in the placeholders
  const FG = [false, false] as const
  const BG = [true, true] as const
  const BUSINESS_HOURS = [false, true] as const

  it('splits at missing columns and group boundaries', () => {
    let model = buildModel()

    expect(computeResourceColRanges(model, 0, 3, 'a')).toEqual([
      { start: 0, end: 1, isStart: true, isEnd: false },
      { start: 1, end: 2, isStart: false, isEnd: true }, // a2 follows a0 but date 1 is missing
    ])
    expect(computeResourceColRanges(model, 0, 3, 'b')).toEqual([
      { start: 2, end: 5, isStart: true, isEnd: true },
    ])
    expect(computeResourceColRanges(model, 0, 3, 'c')).toEqual([])
    expect(computeResourceColRanges(model, 0, 3, '')).toEqual([
      { start: 5, end: 6, isStart: false, isEnd: false },
    ])
  })

  it('puts resource segs in their columns and keyless ones per category', () => {
    let model = buildModel()
    let buckets = {
      a: [dayGridSeg('A', 0, 3)],
      b: [dayGridSeg('B', 1, 2)],
      c: [dayGridSeg('C', 0, 3)],
      '': [dayGridSeg('K', 0, 3)],
    }

    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...FG))).toEqual([
      ['A', 0, 1, true, false], ['A', 1, 2, false, true],
      ['B', 3, 4, true, true],
    ])
    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...BG))).toEqual([
      ['A', 0, 1, true, false], ['A', 1, 2, false, true],
      ['K', 0, 1, true, false], ['K', 1, 2, false, true],
      ['B', 3, 4, true, true],
      ['K', 2, 5, true, true],
      ['K', 5, 6, false, false],
    ])
    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...BUSINESS_HOURS))).toEqual([
      ['A', 0, 1, true, false], ['A', 1, 2, false, true],
      ['B', 3, 4, true, true],
      ['K', 5, 6, false, false],
    ])
  })

  it('ANDs the seg\'s own isStart/isEnd with the column range\'s', () => {
    let model = buildModel()
    let seg = { ...dayGridSeg('B', 0, 3), isStart: false }
    let segs = projectSegs({ a: [], b: [seg], c: [], '': [] }, model, DAY_GRID_LANE, ...FG)

    expect(summarize(segs)).toEqual([['B', 2, 5, false, true]])
    expect(segs[0].eventRange).toBe(seg.eventRange)
  })

  it('drops timeGrid segs with no column', () => {
    let model = buildModel()
    let seg = (name, col) => ({ col, startDate: utc('2024-01-01'), endDate: utc('2024-01-01'), isStart: true, isEnd: true, eventRange: { name } }) as any
    let segs = projectSegs(
      { a: [seg('A', 1), seg('A', 2)], b: [], c: [seg('C', 0)], '': [] },
      model, TIME_GRID_TIMED_LANE, ...FG,
    )

    expect(segs.map((s: any) => [s.eventRange.name, s.col])).toEqual([['A', 1]])
  })

  it('merges only resource interaction metadata, and needs a resource entry to activate', () => {
    let model = buildModel()
    let keyless = { segs: [dayGridSeg('K', 1, 2)], affectedInstances: { k: {} }, isEvent: true } as any
    let resourceC = { segs: [], affectedInstances: { c: {} }, isEvent: false } as any

    expect(projectInteraction({ a: null, b: null, c: null, '': keyless }, model, DAY_GRID_LANE)).toBe(null)

    let res = projectInteraction({ a: null, b: null, c: resourceC, '': keyless }, model, DAY_GRID_LANE)
    expect(Object.keys(res.affectedInstances)).toEqual(['c']) // active through c, which owns no column
    expect(res.isEvent).toBe(false)
    expect(summarize(res.segs)).toEqual([['K', 3, 4, true, true]]) // keyless segs in resource columns only
  })

  it('breaks a span at every date when dates are above resources', () => {
    let model = buildDatesAboveModel()
    let buckets = { a: [dayGridSeg('A', 0, 3)], b: [], '': [dayGridSeg('K', 1, 3)] }

    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...FG))).toEqual([
      ['A', 0, 1, true, false], ['A', 2, 3, false, false], ['A', 4, 5, false, true],
    ])
    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...BG))).toEqual([
      ['A', 0, 1, true, false], ['A', 2, 3, false, false], ['A', 4, 5, false, true],
      ['K', 2, 3, true, false], ['K', 4, 5, false, true],
      ['K', 3, 4, true, false], ['K', 5, 6, false, true],
    ])
  })

  // one resource under each date: its columns are adjacent, but each date is its own group
  it('breaks a span at every date when dates are above a single resource', () => {
    let plain = buildPlain()
    let model = index(plain, [0, 1, 2].map((dateI) => ({
      key: String(dateI),
      cols: [col(plain, dateI, 'a', dateI)],
    })), ['a'])
    let segs = projectSegs({ a: [dayGridSeg('A', 0, 3)], '': [] }, model, DAY_GRID_LANE, ...FG)

    expect(summarize(segs)).toEqual([
      ['A', 0, 1, true, false], ['A', 1, 2, false, false], ['A', 2, 3, false, true],
    ])
  })

  it('renders keyless fg nowhere and keyless bg and business hours in every column of a resourceless model', () => {
    let model = buildResourcelessModel()
    let buckets = { '': [dayGridSeg('K', 0, 3)] }

    expect(projectSegs(buckets, model, DAY_GRID_LANE, ...FG)).toEqual([])
    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...BG))).toEqual([
      ['K', 0, 3, true, true],
    ])
    expect(summarize(projectSegs(buckets, model, DAY_GRID_LANE, ...BUSINESS_HOURS))).toEqual([
      ['K', 0, 3, true, true],
    ])
  })

  // two week rows of the three dates' weekdays, resources above dates: a0 a1 a2 | b0 b1 b2
  it('keeps a multi-row seg\'s row, spreading it over the resource\'s columns', () => {
    let plain = buildPlain(2)
    let groups = ['a', 'b'].map((resourceId, groupI) => ({
      key: resourceId,
      cols: [0, 1, 2].map((dateI) => col(plain, dateI, resourceId, groupI)),
    }))
    let model = index(plain, groups, ['a', 'b'], [[], []])
    let seg = { ...dayGridSeg('B', 0, 2), row: 1 }
    let segs = projectSegs({ a: [], b: [seg], '': [] }, model, DAY_GRID_LANE, ...FG)

    expect(segs.map((s: any) => [s.row, s.start, s.end, s.isStart, s.isEnd])).toEqual([[1, 3, 5, true, true]])
  })

  describe('now indicator', () => {
    const DATE_PROFILE = { activeRange: { start: utc('2024-01-01'), end: utc('2024-01-04') } } as any
    const NOW = utc('2024-01-02', '10:00:00')

    function summarizeNow(segs) {
      return segs.map((seg) => [seg.col, Boolean(seg.showDot)])
    }

    function sliceNow(model, datesAboveResources) {
      return expandNowIndicatorSegs(
        sliceDayTableNowIndicator(NOW, model, DATE_PROFILE, createDuration(0)),
        model,
        datesAboveResources,
      )
    }

    it('puts the line in every column of the date, dotting only the date\'s first with dates above resources', () => {
      expect(summarizeNow(sliceNow(buildDatesAboveModel(), true))).toEqual([[2, true], [3, false]])
    })

    it('dots every column with resources above several dates, placeholders included', () => {
      expect(summarizeNow(sliceNow(buildModel(), false))).toEqual([[3, true], [5, true]])
    })
  })
})

// a marker for a date (and time)
function utc(str: string, time = '00:00:00') {
  return markerFromWallClockMs(new Date(str + 'T' + time + 'Z').valueOf())
}
