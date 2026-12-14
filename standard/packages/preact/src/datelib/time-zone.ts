import * as ZonedDateTimeFns from 'temporal-polyfill/fns/ZonedDateTime'
import * as InstantFns from 'temporal-polyfill/fns/Instant'
import { PlainMs, MS_PER_DAY, arrayToLocalDate, arrayToMarker, dateToLocalArray, markerToArray } from './marker'
import type { ZonedMs } from '@fullcalendar/core/protected-api'

export type { ZonedMs }

const MEMO_LIMIT = 10000

/*
Converts between the two kinds of date: an exact instant (ZonedMs) and what a clock in the zone reads
(PlainMs). 'local' is the system's zone.
*/
export class TimeZone {
  // named zones only. What they're asked recurs across renders: event edges, day starts, window edges
  private offsetMemo = new Map<number, number>()
  private zonedMemo = new Map<number, ZonedMs>()

  constructor(public readonly id: string) {}

  // what the clock is ahead of UTC at an instant, in milliseconds
  offsetAt(z: ZonedMs): number {
    if (this.id === 'UTC') {
      return 0
    }
    if (this.id === 'local') { // not from getTimezoneOffset, which rounds to minutes
      return arrayToMarker(dateToLocalArray(new Date(z))) - z
    }

    return remember(this.offsetMemo, z, () => ZonedDateTimeFns.offsetNanoseconds(
      InstantFns.toZonedDateTimeISO(InstantFns.fromEpochMilliseconds(z), this.id),
    ) / 1e6)
  }

  toPlain(z: ZonedMs): PlainMs {
    return z + this.offsetAt(z) as PlainMs
  }

  /*
  The first instant that reads `p`. A reading skipped by a clock change becomes one later by the length
  of the gap. As Date does, and Temporal's 'compatible'
  */
  toZoned(p: PlainMs): ZonedMs {
    if (this.id === 'UTC') {
      return p as number as ZonedMs
    }
    if (this.id === 'local') {
      return arrayToLocalDate(markerToArray(p)).valueOf() as ZonedMs
    }

    return remember(this.zonedMemo, p, () => {
      // the offsets on either side of any clock change near the reading
      let offsetBefore = this.offsetAt(p - MS_PER_DAY as ZonedMs)
      let offsetAfter = this.offsetAt(p + MS_PER_DAY as ZonedMs)
      let withBefore = p - offsetBefore as ZonedMs // first, if both read `p`
      let withAfter = p - offsetAfter as ZonedMs

      return this.toPlain(withBefore) !== p && this.toPlain(withAfter) === p
        ? withAfter
        : withBefore
    })
  }
}

function remember<Key, Value>(memo: Map<Key, Value>, key: Key, compute: () => Value): Value {
  let value = memo.get(key)

  if (value === undefined) {
    value = compute()

    if (memo.size >= MEMO_LIMIT) {
      memo.clear()
    }
    memo.set(key, value)
  }

  return value
}

// one object per zone, so calendars share what it remembers, and the same zone is the same object
const timeZones = new Map<string, TimeZone>()

export function getTimeZone(id: string): TimeZone {
  let timeZone = timeZones.get(id)

  if (!timeZone) {
    timeZone = new TimeZone(id)
    timeZones.set(id, timeZone)
  }

  return timeZone
}
