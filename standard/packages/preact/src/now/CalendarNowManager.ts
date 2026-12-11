import { DateEnv, DateInput } from '../datelib/env'
import { DateMarker } from '../datelib/marker'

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
  getDateMarker(): DateMarker
  /*
  The exact instant of "now". Unlike a DateMarker, unambiguous during DST transitions.
  When `now` was supplied as a function returning a civil time, resolves deterministically.
  */
  getEpochMs(): number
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
          nowAnchorDate = nowInput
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
      return currentDateEnv!.timestampToMarker(getEpochMs())
    },
    getEpochMs,
    addResetListener(handler) {
      resetListeners.add(handler)
    },
    removeResetListener(handler) {
      resetListeners.delete(handler)
    },
  }

  function getEpochMs(): number {
    return nowAnchorDate
      ? nowAnchorDate.valueOf() + (Date.now() - nowAnchorQueried!)
      : resolveInputToDate(nowFn!(), currentDateEnv!).valueOf()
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
