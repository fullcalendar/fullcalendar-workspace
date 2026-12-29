import { useState } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { createNowTimerRunner, NowTimerRunnerOutput } from './NowTimerRunner'
import { useViewContext } from '../context/useViewContext'

/*
Now, snapped to `unit`, and today's range. Re-renders when they change. The timer runs only while
mounted: it starts in a layout effect and stops on cleanup, so a hidden <Activity>, a Strict Mode
replay or a render that never commits leaves none behind. On a remount, a change that came due while
unmounted is reported right away. See planning/hook-toolkit-spec.md §5.2
*/
export function useNow(unit: string, unitValue?: number, isTimeScale?: boolean): NowTimerRunnerOutput {
  const { nowManager, dateEnv, options } = useViewContext()
  const [, setRenderCount] = useState(0)
  const [runner] = useState(() => createNowTimerRunner(() => {
    setRenderCount(incrementCounter)
  }))

  // layout timing, like the componentDidMount it replaces
  useIsomorphicLayoutEffect(() => {
    runner.start()

    return () => {
      runner.stop()
    }
  }, [])

  // Only slot-based views opt in. An explicit v7 override always has precedence.
  // Slot boundaries come from the displayed axis, so that mode needs an unsnapped clock.
  let { nowIndicatorSnap, slotPrecision } = options
  if (options.nowIndicator && isTimeScale != null && nowIndicatorSnap === 'auto' && slotPrecision !== 'auto') {
    nowIndicatorSnap = slotPrecision === 'day' && !isTimeScale
    if (nowIndicatorSnap) {
      unit = 'day'
    }
  }

  return runner.update({
    nowManager,
    unit,
    unitValue,
    nowIndicatorSnap,
    dateEnv,
  })
}

function incrementCounter(n: number): number {
  return n + 1
}
