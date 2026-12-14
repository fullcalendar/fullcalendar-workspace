import { describe, expect, it } from 'vitest'
import { TimeZone, getTimeZone, type ZonedMs } from '../../../preact/src/datelib/time-zone'
import { markerKey, type PlainMs } from '../../../preact/src/datelib/marker'

const MINUTE = 60000
const DAY = 86400000

function plain(iso: string): PlainMs {
  return Date.parse(iso + 'Z') as PlainMs
}

function zoned(iso: string): ZonedMs {
  return Date.parse(iso) as ZonedMs
}

function readWithIntl(z: number, id: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: id, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(z)
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
}

describe('TimeZone', () => {
  // each with a clock change in the middle of the range
  describe.each([
    ['America/New_York', '2026-03-08'], // skips 2:00 to 3:00
    ['America/New_York', '2026-11-01'], // repeats 1:00 to 2:00
    ['Europe/London', '2026-03-29'],
    ['Europe/London', '2026-10-25'],
    ['Australia/Lord_Howe', '2026-04-05'], // changes by half an hour
    ['Australia/Lord_Howe', '2026-10-04'],
    ['America/Havana', '2026-03-08'], // skips midnight
    ['America/Havana', '2026-11-01'], // repeats midnight
    ['Pacific/Apia', '2011-12-30'], // skips the whole day
    ['Asia/Kolkata', '2026-01-01'],
  ])('%s around %s', (id, day) => {
    const timeZone = new TimeZone(id)
    const middle = Date.parse(day)

    it('reads each instant as Intl does, and finds every instant of each reading', () => {
      const firstByReading = new Map<number, number>()
      const allByReading = new Map<number, number[]>()

      for (let z = middle - 3 * DAY; z < middle + 4 * DAY; z += 10 * MINUTE) {
        const reading = readWithIntl(z, id)
        expect(timeZone.toPlain(z as ZonedMs)).toBe(reading)

        if (!firstByReading.has(reading)) {
          firstByReading.set(reading, z)
          allByReading.set(reading, [])
        }
        allByReading.get(reading)!.push(z)
      }

      for (let p = middle - DAY; p < middle + 2 * DAY; p += 10 * MINUTE) {
        const offsetBefore = readWithIntl(middle - 2 * DAY, id) - (middle - 2 * DAY)
        // a reading that no instant has is in a gap
        expect(timeZone.toZoned(p as PlainMs)).toBe(firstByReading.get(p) ?? p - offsetBefore)
        expect(timeZone.occurrences(p as PlainMs)).toEqual(allByReading.get(p) ?? [])
      }
    })
  })

  it('gives a repeated time its first occurrence', () => {
    const timeZone = new TimeZone('America/New_York')
    expect(timeZone.toZoned(plain('2026-11-01T01:30'))).toBe(zoned('2026-11-01T01:30-04:00'))
    expect(timeZone.toPlain(zoned('2026-11-01T01:30-04:00'))).toBe(plain('2026-11-01T01:30'))
    expect(timeZone.toPlain(zoned('2026-11-01T01:30-05:00'))).toBe(plain('2026-11-01T01:30'))
  })

  it('moves a skipped time later by the length of the gap', () => {
    const timeZone = new TimeZone('America/New_York')
    expect(timeZone.toZoned(plain('2026-03-08T02:30'))).toBe(zoned('2026-03-08T03:30-04:00'))
  })

  it('finds a repeated time on the same side of the change as another instant', () => {
    const timeZone = new TimeZone('America/New_York')
    const oneOClock = plain('2026-11-01T01:00')
    expect(timeZone.nearest(oneOClock, zoned('2026-11-01T01:30-04:00'))).toBe(zoned('2026-11-01T01:00-04:00'))
    expect(timeZone.nearest(oneOClock, zoned('2026-11-01T01:30-05:00'))).toBe(zoned('2026-11-01T01:00-05:00'))
    // across the change: not with that offset
    expect(timeZone.nearest(plain('2026-11-01T00:00'), zoned('2026-11-01T01:30-05:00')))
      .toBe(zoned('2026-11-01T00:00-04:00'))
    // skipped
    expect(timeZone.nearest(plain('2026-03-08T02:00'), zoned('2026-03-08T01:30-05:00')))
      .toBe(zoned('2026-03-08T03:00-04:00'))
  })

  it('finds the start of a day whose midnight repeats', () => {
    const timeZone = new TimeZone('America/Havana') // 1:00 becomes 0:00
    const midnight = plain('2026-11-01T00:00')
    expect(timeZone.nearest(midnight, zoned('2026-11-01T00:30-04:00'))).toBe(zoned('2026-11-01T00:00-04:00'))
    expect(timeZone.nearest(midnight, zoned('2026-11-01T00:30-05:00'))).toBe(zoned('2026-11-01T00:00-05:00'))
  })

  it.each([
    ['America/New_York', '2026-11-01T01:00-05:00'],
    ['America/New_York', '2026-03-08T03:00-04:00'],
    ['local', '2026-11-01T01:00-05:00'],
    ['Australia/Lord_Howe', '2026-04-05T01:30+10:30'],
  ])('finds the next clock change in %s, at %s', (id, changeStr) => {
    const timeZone = new TimeZone(id)
    const change = zoned(changeStr)
    expect(timeZone.nextTransition(change - 5 * MINUTE as ZonedMs, DAY)).toBe(change)
    expect(timeZone.nextTransition(change - 5 * MINUTE as ZonedMs, 5 * MINUTE)).toBe(change)
    expect(timeZone.nextTransition(change - 5 * MINUTE as ZonedMs, 5 * MINUTE - 1)).toBe(null)
    expect(timeZone.nextTransition(change - 5 * MINUTE as ZonedMs, 0)).toBe(null)
    expect(timeZone.nextTransition(change, 2 * DAY)).toBe(null)
  })

  it('gives the system\'s zone the same answers by the name \'local\'', () => {
    const local = new TimeZone('local')
    const named = new TimeZone('America/New_York') // process.env.TZ. see vitest.config.ts

    for (const day of ['2026-03-08', '2026-11-01', '1970-01-01', '1800-01-01']) { // 1800: -4:56:02
      for (let ms = Date.parse(day) - DAY; ms < Date.parse(day) + 2 * DAY; ms += 10 * MINUTE + 1) {
        expect(local.offsetAt(ms as ZonedMs)).toBe(named.offsetAt(ms as ZonedMs))
        expect(local.toZoned(ms as PlainMs)).toBe(named.toZoned(ms as PlainMs))
        expect(local.occurrences(ms as PlainMs)).toEqual(named.occurrences(ms as PlainMs))
      }
    }
  })

  it('reads years 0 to 99 as themselves', () => {
    for (const id of ['UTC', 'local', 'Asia/Tokyo']) {
      const timeZone = new TimeZone(id)
      const reading = plain('0056-03-22T10:00')
      expect(markerKey(timeZone.toPlain(timeZone.toZoned(reading)))).toBe('0056-03-22T10:00:00.000Z')
    }
  })

  it('stays right when asked for more times than it remembers', () => {
    const timeZone = new TimeZone('America/New_York')
    const readings = Array.from({ length: 12000 }, (_, i) => plain('2026-01-01T12:00') + i * MINUTE * 30 as PlainMs)
    const first = readings.map((p) => timeZone.toZoned(p))
    expect(readings.map((p) => timeZone.toZoned(p))).toEqual(first)
    expect(first[0]).toBe(zoned('2026-01-01T12:00-05:00'))
  })

  it('is one object per zone', () => {
    expect(getTimeZone('Asia/Tokyo')).toBe(getTimeZone('Asia/Tokyo'))
    expect(getTimeZone('Asia/Tokyo')).not.toBe(getTimeZone('UTC'))
  })
})
