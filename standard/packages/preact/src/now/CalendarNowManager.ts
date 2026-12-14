import { DateEnv, DateInput } from '../datelib/env'
import { toZonedMs } from '../datelib/date-value'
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
  let nowAnchorMs: number | undefined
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
          nowAnchorQueried = Date.now()
          nowAnchorMs = nowInput != null
            ? toZonedMs(dateEnv.createMarkerMeta(nowInput), dateEnv.zone)
            : nowAnchorQueried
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
      nowAnchorMs !== undefined
        ? nowAnchorMs + (Date.now() - nowAnchorQueried!)
        : toZonedMs(currentDateEnv!.createMarkerMeta(nowFn!()), currentDateEnv!.zone)
    ) as ZonedMs
  }
}
