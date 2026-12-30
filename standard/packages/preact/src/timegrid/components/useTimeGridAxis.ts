import { type Ref, useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useMaxSize } from '../../layout/useMaxSize'
import { useMeasuredState } from '../../layout/useMeasuredState'
import { setRef } from '../../util/vdom'
import { useLatest } from '../../hooks/useLatest'

// Header tiers use numeric keys, slats use date strings, and the all-day label has its own key.
export function useTimeGridAxis(forPrint: boolean) {
  const [axisWidth, setAxisWidth] = useMeasuredState()
  const [slatInnerHeight, setSlatInnerHeight] = useMeasuredState()
  const labelWidths = useMaxSize<number | string>(setAxisWidth)
  const slatHeights = useMaxSize<string>(setSlatInnerHeight)

  // Removing the screen labels empties both size maps. Keep their last
  // committed measurements until the screen can report again.
  const screen = useRef({ axisWidth, slatInnerHeight })
  useIsomorphicLayoutEffect(() => {
    if (!forPrint) {
      screen.current = { axisWidth, slatInnerHeight }
    }
  }, [forPrint, axisWidth, slatInnerHeight])

  return { ...(forPrint ? screen.current : { axisWidth, slatInnerHeight }), labelWidths, slatHeights }
}

/*
Reports the slat height to the layout shell, which scrolls to a time with it. After each commit
that changes it, and null on unmount
*/
export function useSlatHeightReport(slatHeight: number | undefined, slatHeightRef: Ref<number> | undefined): void {
  const reportedRef = useRef<number | undefined>(undefined)
  const targetRef = useLatest(slatHeightRef)

  useIsomorphicLayoutEffect(() => {
    if (reportedRef.current !== slatHeight) {
      setRef(slatHeightRef, reportedRef.current = slatHeight)
    }
  })

  useIsomorphicLayoutEffect(() => () => {
    reportedRef.current = undefined
    setRef(targetRef.current, null)
  }, [])
}
