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

  // every instant that reads `p`, in order: none if a clock change skips it, two if one repeats it
  occurrences(p: PlainMs): ZonedMs[] {
    // what it'd be with the offsets on either side of any clock change near the reading. in order, since
    // a reading repeats when the offset drops
    let before = p - this.offsetAt(p - MS_PER_DAY as ZonedMs) as ZonedMs
    let after = p - this.offsetAt(p + MS_PER_DAY as ZonedMs) as ZonedMs

    return before === after
      ? [before] // no clock change. no other offsets to ask for, and remember, for each slot of a timeline
      : [before, after].filter((z) => this.toPlain(z) === p)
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

    return remember(this.zonedMemo, p, () => (
      this.occurrences(p)[0] ?? p - this.offsetAt(p - MS_PER_DAY as ZonedMs) as ZonedMs
    ))
  }

  // the instant that reads `p` on `near`'s side of a clock change, or the first if it's not there
  nearest(p: PlainMs, near: ZonedMs): ZonedMs {
    let z = p - this.offsetAt(near) as ZonedMs
    return this.toPlain(z) === p ? z : this.toZoned(p)
  }

  /*
  When the clock next changes, if it does within `horizonMs` of `z`. Two changes inside the horizon could
  hide each other, so keep it to a few days
  */
  nextTransition(z: ZonedMs, horizonMs: number): ZonedMs | null {
    let offset = this.offsetAt(z)
    let before = z as number
    let after = z + horizonMs

    if (horizonMs <= 0 || this.offsetAt(after as ZonedMs) === offset) {
      return null
    }

    while (after - before > 1) {
      let middle = Math.floor((before + after) / 2)

      if (this.offsetAt(middle as ZonedMs) === offset) {
        before = middle
      } else {
        after = middle
      }
    }

    return after as ZonedMs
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
