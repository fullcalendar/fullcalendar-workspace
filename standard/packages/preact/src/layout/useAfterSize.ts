import { useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { afterSize } from './resize-observer'
import { useLatest } from '../hooks/useLatest'

/*
For a component that combines its children's size reports (through RefMaps, say): returns a stable
`schedule`, which runs the latest committed `handle` once after the current batch of reports (see
afterSize), if the component is mounted by then. Reports also arrive while it isn't: children report
null when they unmount, or when an <Activity> hides them
*/
export function useAfterSize(handle: () => void): () => void {
  const handleRef = useLatest(handle)
  const isMountedRef = useRef(false)
  const [schedule] = useState(() => {
    const run = () => {
      if (isMountedRef.current) {
        handleRef.current()
      }
    }

    return () => {
      afterSize(run)
    }
  })

  useIsomorphicLayoutEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  return schedule
}
