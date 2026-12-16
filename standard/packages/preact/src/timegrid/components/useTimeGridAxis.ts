import { type Ref, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { useAfterSize } from '../../layout/useAfterSize'
import { RefMap } from '../../util/RefMap'
import { setRef } from '../../util/vdom'
import { useLatest } from '../../hooks/useLatest'

export interface TimeGridAxis {
  axisWidth: number | undefined // the widest label in the axis column
  slatInnerHeight: number | undefined // the tallest slat label
  allDayLabelInnerWidthRef: (width: number | null) => void
  headerLabelInnerWidthRefMap: RefMap<number, number> // keyed by tierNum
  slatLabelInnerWidthRefMap: RefMap<string, number> // keyed by slatMeta.key
  slatLabelInnerHeightRefMap: RefMap<string, number> // keyed by slatMeta.key
}

/*
The axis measurements TimeGridLayoutNormal and TimeGridLayoutPannable share: the axis column's width,
from the widest of its labels, and the tallest slat label, which sets the minimum slat height
*/
export function useTimeGridAxis(): TimeGridAxis {
  const [axisWidth, setAxisWidth] = useState<number | undefined>(undefined)
  const [slatInnerHeight, setSlatInnerHeight] = useState<number | undefined>(undefined)
  const lastRef = useRef<{ axisWidth?: number, slatInnerHeight?: number }>({}) // what was last set

  const scheduleAxisWidths = useAfterSize(() => {
    let max = axis.allDayLabelInnerWidth || 0 // guard against all-day slot hidden

    for (const headerLabelInnerWidth of axis.headerLabelInnerWidthRefMap.current.values()) {
      max = Math.max(max, headerLabelInnerWidth)
    }

    for (const slatLabelInnerWidth of axis.slatLabelInnerWidthRefMap.current.values()) {
      max = Math.max(max, slatLabelInnerWidth)
    }

    if (lastRef.current.axisWidth !== max) {
      setAxisWidth(lastRef.current.axisWidth = max)
    }
  })

  const scheduleSlatInnerHeights = useAfterSize(() => {
    let max = 0

    for (const slatLabelInnerHeight of axis.slatLabelInnerHeightRefMap.current.values()) {
      max = Math.max(max, slatLabelInnerHeight)
    }

    if (lastRef.current.slatInnerHeight !== max) {
      setSlatInnerHeight(lastRef.current.slatInnerHeight = max)
    }
  })

  const [axis] = useState(() => {
    const axis = {
      allDayLabelInnerWidth: null as number | null,
      allDayLabelInnerWidthRef(width: number | null) {
        axis.allDayLabelInnerWidth = width
        scheduleAxisWidths()
      },
      headerLabelInnerWidthRefMap: new RefMap<number, number>(scheduleAxisWidths),
      slatLabelInnerWidthRefMap: new RefMap<string, number>(scheduleAxisWidths),
      slatLabelInnerHeightRefMap: new RefMap<string, number>(scheduleSlatInnerHeights),
    }
    return axis
  })

  return {
    axisWidth,
    slatInnerHeight,
    allDayLabelInnerWidthRef: axis.allDayLabelInnerWidthRef,
    headerLabelInnerWidthRefMap: axis.headerLabelInnerWidthRefMap,
    slatLabelInnerWidthRefMap: axis.slatLabelInnerWidthRefMap,
    slatLabelInnerHeightRefMap: axis.slatLabelInnerHeightRefMap,
  }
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
