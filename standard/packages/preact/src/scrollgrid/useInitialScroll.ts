import { type RefObject, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { ScrollerInterface, type ScrollCoords } from './scroller-types'
import { useLatest } from '../hooks/useLatest'

export type ScrollTarget<Logical> =
  { logical: Logical } | // e.g. a date or time. projected whenever geometry changes
  { position: ScrollCoords } // where the user scrolled to

export interface InitialScrollInput<Logical> {
  scrollerRef: RefObject<ScrollerInterface | null>
  isEnabled: boolean // false while printing
  createInitial: () => Logical // once per instance, and on each reset
  resetKey: unknown // a new value resets the target, if isResetOnChange. e.g. the date profile
  isResetOnChange: boolean
  project: (logical: Logical) => ScrollCoords | undefined // undefined while measurements are missing
  isUserScroll: (isDevice: boolean) => boolean // whether a scroll end replaces the target
  readPosition?: (scroller: ScrollerInterface) => ScrollCoords // what a user scroll records. default x and y
  // which scroller a reset scrolls to x 0, if any. one whose current is null is skipped
  resetXScrollerRef?: RefObject<ScrollerInterface | null>
  // applied to every target before scrolling, e.g. to the max scroll. a position target is then applied
  // again on every geometry change, because the clamp may have held it short (as the timelines did)
  clamp?: (coords: ScrollCoords) => ScrollCoords
}

// all stable
export interface InitialScroll<Logical> {
  handleGeometry: () => void // call when the measurements `project` uses change
  handleScroller: () => void // call when scrollerRef changes outside of a commit
  handleRange: () => void // call when only how far the scroller can scroll changes
  scrollToLogical: (logical: Logical) => void // replaces the target, e.g. for a scroll request
  // replaces the target with where the scroller already is, e.g. recorded during a scroll, before it ends
  setPosition: (position: ScrollCoords) => void
  // for code that reads the target while rendering, and projects it with that render's measurements
  // (`project` would use the last committed render's)
  getTarget: () => ScrollTarget<Logical>
  // whether this resetKey differs from the committed one, so the target resets in this commit's layout
  // effects, if isResetOnChange. for render-time readers, which would otherwise see the old target
  isResetPending: (resetKey: unknown) => boolean
  // where this hook's latest scroll to the current target left the scroller, null if it hasn't scrolled
  // to it. tells a scroll listener this hook's own scrolls from others
  getAppliedPosition: () => ScrollCoords | null
}

/*
Owns when a scroller is scrolled to its initial target, and keeps that target per instance, not per
mount. So a remount from Strict Mode or a shown <Activity> re-applies the current target, or the
position the user scrolled to, instead of jumping back to the initial one (#8112 bug 2).
Applying a logical target first also scrolls resetXScrollerRef to x 0, as the layouts did on reset.
A position the scroller can't reach yet (content still measuring, e.g. after print) is re-applied on
geometry changes until it's reached. A new scroller (the layout swapped it) gets the target too.
See planning/hook-toolkit-spec.md §5.3
*/
export function useInitialScroll<Logical>(input: InitialScrollInput<Logical>): InitialScroll<Logical> {
  const latestRef = useLatest(input)
  const [targetRef] = useState(() => ({
    current: { logical: input.createInitial() } as ScrollTarget<Logical>,
  }))
  const isPositionPendingRef = useRef(false) // a position target not reached yet
  const isCutShortRef = useRef(false) // the latest scroll to the target, of either kind, stopped before it
  const appliedPositionRef = useRef<ScrollCoords | null>(null)
  const resetKeyRef = useRef(input.resetKey)
  const wasEnabledRef = useRef(input.isEnabled)
  const attachedRef = useRef<{ scroller: ScrollerInterface, handleScrollEnd: (isDevice: boolean) => void } | null>(null)

  function applyTarget(isGeometryOnly: boolean) {
    const { scrollerRef, resetXScrollerRef, isEnabled, project, clamp } = latestRef.current
    const scroller = scrollerRef.current
    const target = targetRef.current

    if (scroller && isEnabled) {
      if ('logical' in target) {
        const coords = project(target.logical)

        if (coords) {
          const position = clamp ? clamp(coords) : coords
          scroller.scrollTo(position)
          appliedPositionRef.current = readPosition(scroller)
          isCutShortRef.current = !isPositionReached(appliedPositionRef.current, position)
        }
        if (!isGeometryOnly) {
          resetXScrollerRef?.current?.scrollTo({ x: 0 })
        }
      } else if (!isGeometryOnly || isPositionPendingRef.current || clamp) {
        const position = clamp ? clamp(target.position) : target.position
        scroller.scrollTo(position)
        appliedPositionRef.current = readPosition(scroller)
        isPositionPendingRef.current = isCutShortRef.current = !isPositionReached(appliedPositionRef.current, position)
      }
    }
  }

  function readPosition(scroller: ScrollerInterface): ScrollCoords {
    const { readPosition } = latestRef.current
    return readPosition ? readPosition(scroller) : { x: scroller.x, y: scroller.y }
  }

  function setTarget(target: ScrollTarget<Logical>) {
    targetRef.current = target
    isPositionPendingRef.current = false
    isCutShortRef.current = false
    appliedPositionRef.current = null
  }

  // returns whether the scroller changed
  function syncListener(): boolean {
    const { scrollerRef, isEnabled } = latestRef.current
    const scroller = isEnabled ? scrollerRef.current : null

    if (scroller === attachedRef.current?.scroller) {
      return false
    }

    detachListener()

    if (scroller) {
      const handleScrollEnd = (isDevice: boolean) => {
        if (latestRef.current.isUserScroll(isDevice)) {
          setTarget({ position: readPosition(scroller) })
        }
      }
      scroller.addScrollEndListener(handleScrollEnd)
      attachedRef.current = { scroller, handleScrollEnd }
    }

    return true
  }

  function detachListener() {
    const attached = attachedRef.current

    if (attached) {
      attached.scroller.removeScrollEndListener(attached.handleScrollEnd)
      attachedRef.current = null
    }
  }

  // each mount, including a shown <Activity> and a Strict Mode replay
  useIsomorphicLayoutEffect(() => {
    syncListener()
    applyTarget(false)
    return detachListener
  }, [])

  // every commit
  useIsomorphicLayoutEffect(() => {
    const { resetKey, isResetOnChange, isEnabled, createInitial } = input
    let shouldApply = false

    if (resetKey !== resetKeyRef.current) {
      resetKeyRef.current = resetKey

      if (isResetOnChange) {
        setTarget({ logical: createInitial() })
        shouldApply = true
      }
    }

    if (isEnabled && !wasEnabledRef.current) { // leaving print
      shouldApply = true
    }
    wasEnabledRef.current = isEnabled

    // a new scroller (e.g. the layout changed with dayMinWidth) starts at 0, so re-apply
    if (syncListener() && attachedRef.current) {
      shouldApply = true
    }

    if (shouldApply) {
      applyTarget(false)
    }
  })

  const [scroll] = useState<InitialScroll<Logical>>(() => ({
    handleGeometry() {
      applyTarget(true)
    },
    handleScroller() {
      if (syncListener() && attachedRef.current) {
        applyTarget(false)
      }
    },
    handleRange() {
      if (isCutShortRef.current) {
        applyTarget(true)
      }
    },
    scrollToLogical(logical: Logical) {
      setTarget({ logical })
      applyTarget(true)
    },
    setPosition(position: ScrollCoords) {
      setTarget({ position })
    },
    getTarget() {
      return targetRef.current
    },
    isResetPending(resetKey: unknown) {
      return resetKey !== resetKeyRef.current
    },
    getAppliedPosition() {
      return appliedPositionRef.current
    },
  }))
  return scroll
}

// within a pixel, as browsers round scroll positions. a FullGrid gets to a row by itself, once it can
function isPositionReached(current: ScrollCoords, target: ScrollCoords): boolean {
  return (target.x == null || Math.abs(current.x - target.x) < 1) &&
    (target.y == null || Math.abs(current.y - target.y) < 1)
}
