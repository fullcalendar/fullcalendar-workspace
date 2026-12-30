import {
  createGridScroller,
  DateProfile,
  type GridHandle,
  ScrollerInterface,
  useInitialScroll,
  useIsomorphicLayoutEffect,
  useViewContext,
} from '@fullcalendar/preact/protected-api'
import type { Duration } from '@fullcalendar/preact/public-api'
import { useRef, useState } from 'react'
import { TimelineDateProfile } from './timeline-date-profile'
import { clampScrollX, computeTimelineScrollX, timeToScrollX } from './timeline-positioning'

export interface TimelineScrollInput {
  dateProfile: DateProfile
  tDateProfile: TimelineDateProfile
  slotWidth: number | undefined // no scrolling to a time without one
  clientWidth: number | undefined // of the time pane
  forPrint: boolean
}

export interface TimelineScroll {
  handleGrid: (grid: GridHandle | null) => void // the grid with a `time` pane, once it's measured
  handleRange: () => void // call when only how far the pane can scroll changes
  getPrintX: () => number // where the screen was scrolled to
}

/*
A timeline's horizontal scroll: to scrollTime at first and to a requested time, and then wherever the user
scrolls to. A scroll to a time follows the slots, whose width can change
*/
export function useTimelineScroll(input: TimelineScrollInput): TimelineScroll {
  const { dateEnv, options, emitter } = useViewContext()
  const { dateProfile, tDateProfile, slotWidth, clientWidth } = input
  const scrollerRef = useRef<ScrollerInterface | null>(null)

  // When the slots fit without scrolling, scrollTo() does nothing, so an uncapped target would linger,
  // and print would skip the leading slots (#8093)
  const maxX = (slotWidth != null && clientWidth != null)
    ? Math.max(0, tDateProfile.slotCnt * slotWidth - clientWidth)
    : undefined

  const scroll = useInitialScroll<Duration>({
    scrollerRef,
    isEnabled: !input.forPrint,
    createInitial: () => options.scrollTime,
    resetKey: dateProfile,
    isResetOnChange: options.scrollTimeReset,
    project: (time) => slotWidth != null
      ? { x: timeToScrollX(time, dateEnv, dateProfile, tDateProfile, slotWidth) }
      : undefined,
    clamp: (coords) => ({ x: clampScrollX(coords.x, maxX) }),
    isUserScroll: (isDevice) => isDevice,
    readPosition: (scroller) => ({ x: scroller.x }),
  })

  const [handleGrid] = useState(() => {
    const scroller = createGridScroller({ pane: 'time' })

    // A scroll replaces the target at once, not only when it ends: it can bring wider labels into view,
    // and scrolling to a time again would undo it. Not the target's own scroll, judged by where that left
    // the scroller, which may have clamped it. Nor a resize, which the target outlives
    scroller.addScrollListener((_isDevice, x, isResize) => {
      const applied = scroll.getAppliedPosition()

      if (!isResize && (!applied || Math.abs(x - applied.x) >= 1)) {
        scroll.setPosition({ x })
      }
    })

    // the grid is ready once it's measured, after this component's commit
    return (grid: GridHandle | null) => {
      scroller.attach(grid)
      scrollerRef.current = grid && scroller
      scroll.handleScroller()
    }
  })

  useIsomorphicLayoutEffect(() => {
    scroll.handleGeometry()
  }, [dateProfile, slotWidth, maxX])

  useIsomorphicLayoutEffect(() => {
    emitter.on('_timeScrollRequest', scroll.scrollToLogical)

    return () => {
      emitter.off('_timeScrollRequest', scroll.scrollToLogical)
    }
  }, [emitter])

  return {
    handleGrid,
    handleRange: scroll.handleRange,
    // a reset that this render causes isn't applied until its effects
    getPrintX: () => computeTimelineScrollX(
      (options.scrollTimeReset && scroll.isResetPending(dateProfile))
        ? { logical: options.scrollTime }
        : scroll.getTarget(),
      dateEnv,
      dateProfile,
      tDateProfile,
      slotWidth,
      maxX,
    ) ?? 0,
  }
}
