import { useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { useAfterSize } from '../layout/useAfterSize'
import { RefMap } from '../util/RefMap'

export interface LaneComputation<Result> {
  minHeight: number
  settled: boolean
  result: Result
}

// Only mounted lanes keep samples and placement caches. The scroll controller
// retains their settled contribution independently across virtual unmounts.
export function useComputedLanes<Row extends { key: string }, Cache, Result>(
  createCache: (invalidate: () => void) => Cache,
  computeLane: (row: Row, cache: Cache) => LaneComputation<Result>,
  invalidate: () => void,
) {
  const schedule = useAfterSize(invalidate)
  const mounted = useRef(new Map<string, Cache>())
  const next = new Map<string, Cache>()
  const computed = new Map<string, LaneComputation<Result>>()

  useIsomorphicLayoutEffect(() => {
    mounted.current = next
  })

  function compute(row: Row, cache: Cache) {
    let lane = computed.get(row.key)
    if (!lane) {
      lane = computeLane(row, cache)
      computed.set(row.key, lane)
    }
    return lane
  }

  return {
    // New rows start with no samples. Use the retained height or the estimate
    // until the first reports from their measurement boxes.
    measure(row: Row) {
      const cache = mounted.current.get(row.key)
      return cache && compute(row, cache)
    },
    render(row: Row) {
      const cache = mounted.current.get(row.key) ?? createCache(schedule)
      next.set(row.key, cache)
      return compute(row, cache).result
    },
  }
}

export function createLaneSamples(invalidate: () => void) {
  // A removed item is already absent from placement. Still delete its
  // sample, but avoid invalidating the entire grid as a lane scrolls out.
  function onSample(value: number | null) {
    if (value != null) {
      invalidate()
    }
  }
  return {
    items: new RefMap<string, number>(onSample),
    controls: new RefMap<string, number>(onSample),
    // Top and bottom exist for the lane's entire lifetime. Keep their
    // samples when Activity temporarily detaches the measurement refs.
    extras: new RefMap<string, number>(invalidate, true),
  }
}
