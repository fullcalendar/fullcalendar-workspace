import { DateEnv, DateInput } from '../datelib/env'
import { PlainMs } from '../datelib/marker'
import { ZonedMs } from '../datelib/time-zone'

/*
The calendar's source of "now": the `now` option (a fixed date that then advances with the clock, or a
function), or the clock. A closure so its private state minifies.
TODO: test switching timezones when NO timezone plugin
*/
export interface CalendarNowManager {
  handleInput(
    dateEnv: DateEnv, // will change if timezone setup changed
    nowInput: DateInput | (() => DateInput),
  ): void
  getDateMarker(): PlainMs
  /*
  The exact instant of "now". Unlike a marker, unambiguous during DST transitions.
  When `now` was supplied as a function returning a civil time, resolves deterministically.
  */
  getEpochMs(): ZonedMs
  addResetListener(handler: () => void): void
  removeResetListener(handler: () => void): void
}

export function createNowManager(): CalendarNowManager {
  let currentDateEnv: DateEnv | undefined
  let resetListeners = new Set<() => void>()
  // technique 1
  let nowAnchorDate: Date | undefined
  let nowAnchorQueried: number | undefined // epoch-milliseconds when nowAnchor created
  // technique 2
  let nowFn: (() => DateInput) | undefined

  return {
    handleInput(dateEnv, nowInput) {
      const oldDateEnv = currentDateEnv

      if (dateEnv !== oldDateEnv) {
        if (typeof nowInput === 'function') {
          nowFn = nowInput
        } else if (!oldDateEnv) { // first time?
          // inputs that express an exact instant (ISO with offset, Date, epoch ms) keep their
          // exact epoch (marker round-trips are ambiguous during DST folds). civil inputs
          // resolve deterministically to the first occurrence.
          nowAnchorDate = nowInput != null
            ? resolveInputToDate(nowInput, dateEnv)
            : new Date()
          nowAnchorQueried = Date.now()
        }

        currentDateEnv = dateEnv

        // not first time? fire reset handlers
        if (oldDateEnv) {
          for (const resetListener of resetListeners.values()) {
            resetListener()
          }
        }
      }
    },
    getDateMarker() {
      return currentDateEnv!.zone.toPlain(getEpochMs())
    },
    getEpochMs,
    addResetListener(handler) {
      resetListeners.add(handler)
    },
    removeResetListener(handler) {
      resetListeners.delete(handler)
    },
  }

  function getEpochMs(): ZonedMs {
    return (
      nowAnchorDate
        ? nowAnchorDate.valueOf() + (Date.now() - nowAnchorQueried!)
        : resolveInputToDate(nowFn!(), currentDateEnv!).valueOf()
    ) as ZonedMs
  }
}

/*
Resolves a date input to an exact-instant Date. Prefers the instant the input itself
expressed (unambiguous during DST folds); falls back to first-occurrence resolution.
*/
function resolveInputToDate(input: DateInput, dateEnv: DateEnv): Date {
  const meta = dateEnv.createMarkerMeta(input)

  return meta.instantMs != null
    ? new Date(meta.instantMs)
    : dateEnv.toDate(meta.marker)
}
