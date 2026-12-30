import { type Ref, useRef, useState } from 'react'
import { useLatest } from '../hooks/useLatest'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { RefMap } from '../util/RefMap'
import { setRef } from '../util/vdom'
import { useAfterSize } from './useAfterSize'

// Report the largest child measurement once per batch, including shrinkage when a child leaves.
export function useMaxSize<Key>(target: Ref<number> | undefined): RefMap<Key, number> {
  const targetRef = useLatest(target)
  const reported = useRef<number | undefined>(undefined)
  const schedule = useAfterSize(() => {
    let max = 0
    for (const size of sizes.current.values()) {
      max = Math.max(max, size)
    }
    if (reported.current !== max) {
      reported.current = max
      setRef(target, max)
    }
  })
  const [sizes] = useState(() => new RefMap<Key, number>(schedule))

  useIsomorphicLayoutEffect(() => () => {
    reported.current = undefined
    setRef(targetRef.current, null)
  }, [])

  return sizes
}
