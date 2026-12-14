import { PlainMs, MS_PER_DAY, startOfDay, addDays } from '../datelib/marker'
import { createDuration } from '../datelib/duration'
import { DayRange } from '../datelib/date-range'
import { DateEnv } from '../datelib/env'
import { ZonedMs } from '../datelib/time-zone'
import { CalendarNowManager } from './CalendarNowManager'

export interface NowTimerRunnerInput {
  unit: string,
  unitValue: number
  nowIndicatorSnap: boolean | 'auto'
  nowManager: CalendarNowManager
  dateEnv: DateEnv
}

export interface NowTimerRunnerOutput {
  nowDate: PlainMs
  nowMs: ZonedMs // exact instant of nowDate. unambiguous during DST transitions
  todayRange: DayRange
}

export interface NowTimerRunner {
  /*
  Computes now. Pure unless started: called during render, where arming a timer would leak from
  renders that never commit (Suspense) or that happen while hidden (<Activity>), because nothing
  would call stop(). Timers are only armed between start() and stop(), which run on mount/unmount.
  */
  update(input: NowTimerRunnerInput): NowTimerRunnerOutput

  /*
  Called on mount, including remounts from Strict Mode and <Activity>. If the output was due to
  change while not started (time passed while hidden, or between render and mount), it's recomputed
  and the change reported. Otherwise the timer waits out the remainder, so mounting alone never
  causes a re-render.
  */
  start(): void

  stop(): void
}

// a closure so its private state minifies
export function createNowTimerRunner(handleChange: () => void): NowTimerRunner {
  // input
  let unit: string
  let unitValue: number
  let nowIndicatorSnap: boolean | 'auto'
  let nowManager: CalendarNowManager
  let dateEnv: DateEnv

  // output
  let nowDate: PlainMs
  let nowMs: ZonedMs
  let todayRange: DayRange

  // internal
  let timeoutId: any
  let nextChangeMs: number // epoch ms when the output is next expected to change
  let hasInputs = false
  let isStarted = false

  return {
    update(input) {
      if (
        !hasInputs ||
        input.unit !== unit ||
        input.unitValue !== unitValue ||
        input.nowIndicatorSnap !== nowIndicatorSnap ||
        input.nowManager !== nowManager ||
        input.dateEnv !== dateEnv
      ) {
        const hadInputs = hasInputs
        const prevNowManager = nowManager

        hasInputs = true
        unit = input.unit
        unitValue = input.unitValue
        nowIndicatorSnap = input.nowIndicatorSnap
        nowManager = input.nowManager
        dateEnv = input.dateEnv

        // recompute outputs — a dateEnv (timezone) change re-projects the same exact "now"
        // to a different civil time. (the nowManager reset listener can't do this: it fires
        // before this runner receives the new dateEnv, so it recomputes with the old one)
        const timing = computeTiming()
        nowDate = timing.nowDate
        nowMs = timing.nowMs
        todayRange = timing.todayRange
        nextChangeMs = timing.epochMs + timing.waitMs

        if (isStarted) {
          if (hadInputs) {
            disarm(prevNowManager)
          }
          arm(timing.waitMs)
        }
      }

      return { nowDate, nowMs, todayRange }
    },

    start() {
      if (!isStarted) {
        isStarted = true

        if (hasInputs) {
          const remainingMs = nextChangeMs - nowManager.getEpochMs()

          if (remainingMs <= 0) {
            arm(refresh())
          } else {
            arm(remainingMs)
          }
        }
      }
    },

    stop() {
      if (isStarted) {
        isStarted = false

        if (hasInputs) {
          disarm(nowManager)
        }
      }
    },
  }

  function arm(waitMs?: number) {
    // SSR check. start() only runs on mount, which doesn't happen on the server, but vanilla
    // calendars start in their constructor
    if (isLiveEnvironment()) {
      armTimeout(waitMs)
      nowManager.addResetListener(handleRefresh)

      // fired tab becomes visible after being hidden
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
  }

  function disarm(prevNowManager: CalendarNowManager) {
    if (isLiveEnvironment()) {
      clearTimer()
      prevNowManager.removeResetListener(handleRefresh)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }

  function computeTiming() {
    let snap = nowIndicatorSnap
    let { zone } = dateEnv
    let unroundedNowMs = nowManager.getEpochMs()
    let unroundedNow = zone.toPlain(unroundedNowMs)

    if (snap === 'auto') {
      snap =
        // large unit?
        /year|month|week|day/.test(unit) ||
        // if slotDuration 30 mins for example, would NOT appear to snap (legacy behavior)
        (unitValue || 1) === 1
    }

    let newNowDate: PlainMs
    let newNowMs: ZonedMs
    let waitMs: number

    if (snap) {
      newNowDate = dateEnv.startOf(unroundedNow, unit) // aka currentUnitStart
      newNowMs = zone.nearest(newNowDate, unroundedNowMs)
      let nextUnitStart = dateEnv.add(newNowDate, createDuration(1, unit))
      waitMs = zone.nearest(nextUnitStart, unroundedNowMs) - unroundedNowMs

      // a clock change before then also changes the display: where an hour repeats, the clock goes back to
      // an earlier unit's start, and no unit ends. Computing again there gets the new offset
      let transitionMs = zone.nextTransition(unroundedNowMs, Math.min(waitMs, MS_PER_DAY))
      if (transitionMs != null) {
        waitMs = transitionMs - unroundedNowMs
      }
    } else {
      newNowDate = unroundedNow
      newNowMs = unroundedNowMs
      waitMs = 1000 * 60 // 1 minute
    }

    // there is a max setTimeout ms value (https://stackoverflow.com/a/3468650/96342)
    // ensure no longer than a day
    waitMs = Math.min(MS_PER_DAY, waitMs)

    return {
      nowDate: newNowDate,
      nowMs: newNowMs,
      todayRange: buildDayRange(newNowDate),
      epochMs: unroundedNowMs,
      waitMs,
    }
  }

  function armTimeout(waitMs: number = computeTiming().waitMs) {
    // NOTE: timeout could take longer than expected if tab sleeps,
    // which is why we listen to 'visibilitychange'
    timeoutId = setTimeout(() => {
      // NOTE: timeout could also return *earlier* than expected, and we need to wait like 2 ms more
      // This is why use use same waitMs from computeTiming
      const timing = computeTiming()
      nowDate = timing.nowDate
      nowMs = timing.nowMs
      todayRange = timing.todayRange
      nextChangeMs = timing.epochMs + timing.waitMs
      handleChange()
      armTimeout(timing.waitMs)
    }, waitMs)
  }

  function clearTimer() {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = undefined
    }
  }

  // recomputes now, and reports a change
  function refresh(): number {
    let timing = computeTiming()
    nextChangeMs = timing.epochMs + timing.waitMs

    if (
      timing.nowDate !== nowDate ||
      timing.nowMs !== nowMs // marker alone can't detect fold-hour changes
    ) {
      nowDate = timing.nowDate
      nowMs = timing.nowMs
      todayRange = timing.todayRange
      handleChange()
    }

    return timing.waitMs
  }

  function handleRefresh() {
    let waitMs = refresh()

    clearTimer()
    armTimeout(waitMs)
  }

  function handleVisibilityChange() {
    if (!document.hidden) {
      handleRefresh()
    }
  }
}

// false when server-side rendering
function isLiveEnvironment(): boolean {
  return typeof document !== 'undefined'
}

function buildDayRange(date: PlainMs): DayRange { // TODO: make this a general util
  let start = startOfDay(date)
  let end = addDays(start, 1)

  return { start, end }
}
