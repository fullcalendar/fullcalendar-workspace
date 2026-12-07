import { sortEventSegs, useDateEnv, useViewOptions } from '@fullcalendar/preact/protected-api'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type TimelineDateProfile } from './timeline-date-profile'
import { type TimelineEventSeg } from './seg-placement-adapter'
import { resolveTimelineEventProjectionSizing } from './slot-estimate'
import { TimelinePrintHeights, TimelinePrintLayout, buildTimelinePrintPlan } from './print-adapter'

/*
A timeline lane's print bands: the shared pipeline (sort, projection sizing, plan, measured band
layout), re-rendering when the measured heights settle. In its own file, so print-adapter.ts stays
free of React and its pure layout functions can be unit-tested in Node
*/
export function useTimelinePrintBands(
  fgEventSegs: TimelineEventSeg[],
  tDateProfile: TimelineDateProfile,
  slotWidth: number | undefined,
): { layout: TimelinePrintLayout, printHeights: TimelinePrintHeights } {
  const dateEnv = useDateEnv()
  const options = useViewOptions()
  const [, setRenderCount] = useState(0)
  const isActiveRef = useRef(false)
  const [printHeights] = useState(() => new TimelinePrintHeights(() => {
    if (isActiveRef.current) {
      setRenderCount(incrementCounter)
    }
  }))

  useLayoutEffect(() => {
    isActiveRef.current = true

    return () => {
      isActiveRef.current = false
    }
  }, [])

  const fgSegs = useMemo(
    () => sortEventSegs(fgEventSegs, options.eventOrder),
    [fgEventSegs, options.eventOrder],
  )
  const projectionSizing = resolveTimelineEventProjectionSizing(
    slotWidth,
    options.eventMinWidth,
  )
  const plan = useMemo(
    () => buildTimelinePrintPlan(
      fgSegs,
      dateEnv,
      tDateProfile,
      projectionSizing.slotWidth,
      projectionSizing.eventMinWidth,
      options.eventOrderStrict,
    ),
    [fgSegs, dateEnv, tDateProfile, projectionSizing.slotWidth, projectionSizing.eventMinWidth, options.eventOrderStrict],
  )

  return { layout: printHeights.buildLayout(plan), printHeights }
}

function incrementCounter(n: number): number {
  return n + 1
}
