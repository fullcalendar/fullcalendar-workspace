import { settleClearTimeout, settleSetTimeout } from './settle'

/*
Runs `drained` once per burst of requests: right away, or after a delay (the latest request's), and
again while requests keep coming in during the run. Pausing (per scope, nestable) holds the run until
every scope resumes
*/
export interface DelayedRunner {
  request(delay?: number): void
  pause(scope?: string): void
  resume(scope?: string, force?: boolean): void
  clear(): void
}

// a closure so its private state minifies
export function createDelayedRunner(
  drained: () => void,
  isSettleUntracked = false, // for long delays that tests shouldn't wait on. see util/settle
): DelayedRunner {
  let isRunning = false
  let isDirty = false
  let pauseDepths: { [scope: string]: number } = {}
  let timeoutId: number = 0

  return {
    request(delay) {
      isDirty = true

      if (!isPaused()) {
        clearTimer()

        if (delay == null) {
          tryDrain()
        } else {
          timeoutId = isSettleUntracked
            ? setTimeout(tryDrain, delay) as unknown as number // NOT OPTIMAL! TODO: look at debounce
            : settleSetTimeout(tryDrain, delay)
        }
      }
    },

    pause(scope = '') {
      pauseDepths[scope] = (pauseDepths[scope] || 0) + 1

      clearTimer()
    },

    resume(scope = '', force) {
      if (scope in pauseDepths) {
        if (force) {
          delete pauseDepths[scope]
        } else {
          pauseDepths[scope] -= 1
          let depth = pauseDepths[scope]

          if (depth <= 0) {
            delete pauseDepths[scope]
          }
        }

        tryDrain()
      }
    },

    clear() {
      clearTimer()
      isDirty = false
      pauseDepths = {}
    },
  }

  function isPaused() {
    return Object.keys(pauseDepths).length
  }

  function tryDrain() {
    if (!isRunning && !isPaused()) {
      isRunning = true

      while (isDirty) {
        isDirty = false
        drained() // might set isDirty to true again
      }

      isRunning = false
    }
  }

  function clearTimer() {
    if (timeoutId) {
      if (isSettleUntracked) {
        clearTimeout(timeoutId)
      } else {
        settleClearTimeout(timeoutId)
      }
      timeoutId = 0
    }
  }
}
