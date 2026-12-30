import classNames from '../../styles.module.css'
import { ScrollGeomCache } from '../ScrollGeomCache'
import { ElementScrollGeomCache } from '../ElementScrollGeomCache'
import { WindowScrollGeomCache } from '../WindowScrollGeomCache'

interface Edge {
  scrollCache: ScrollGeomCache
  name: 'top' | 'left' | 'right' | 'bottom'
  distance: number // how many pixels the current pointer is from the edge
}

const EDGE_THRESHOLD = 50 // pixels
const MAX_VELOCITY = 300 // pixels per second

// If available we are using native "performance" API instead of "Date"
// Read more about it on MDN:
// https://developer.mozilla.org/en-US/docs/Web/API/Performance
const getTime = typeof performance === 'function' ? (performance as any).now : Date.now

/*
For a pointer interaction, automatically scrolls certain scroll containers when the pointer
approaches the edge.

The caller must call start + handleMove + stop.
*/
export interface AutoScroller {
  isEnabled: boolean // set by the caller
  start(pageX: number, pageY: number, scrollStartEl: HTMLElement): void
  handleMove(pageX: number, pageY: number): void
  stop(): void
}

// a closure so its private state minifies
export function createAutoScroller(): AutoScroller {
  let pointerScreenX: number | null = null
  let pointerScreenY: number | null = null
  let isAnimating = false
  let scrollCaches: ScrollGeomCache[] | null = null
  let activeCache: ScrollGeomCache | null = null
  let msSinceRequest: number

  // protect against the initial pointerdown being too close to an edge and starting the scroll
  let everMovedUp = false
  let everMovedDown = false
  let everMovedLeft = false
  let everMovedRight = false

  const autoScroller: AutoScroller = {
    isEnabled: true,

    start(pageX, pageY, scrollStartEl) {
      if (autoScroller.isEnabled) {
        scrollCaches = buildCaches(scrollStartEl)
        pointerScreenX = null
        pointerScreenY = null
        everMovedUp = false
        everMovedDown = false
        everMovedLeft = false
        everMovedRight = false
        autoScroller.handleMove(pageX, pageY)
      }
    },

    handleMove(pageX, pageY) {
      if (autoScroller.isEnabled) {
        let newPointerScreenX = pageX - window.scrollX
        let newPointerScreenY = pageY - window.scrollY

        let yDelta = pointerScreenY === null ? 0 : newPointerScreenY - pointerScreenY
        let xDelta = pointerScreenX === null ? 0 : newPointerScreenX - pointerScreenX

        if (yDelta < 0) {
          everMovedUp = true
        } else if (yDelta > 0) {
          everMovedDown = true
        }

        if (xDelta < 0) {
          everMovedLeft = true
        } else if (xDelta > 0) {
          everMovedRight = true
        }

        pointerScreenX = newPointerScreenX
        pointerScreenY = newPointerScreenY

        if (!isAnimating) {
          isAnimating = true
          requestAnimation(getTime())
        }
      }
    },

    stop() {
      if (autoScroller.isEnabled) {
        isAnimating = false // will stop animation
        activeCache = null
        scrollCaches = null
      }
    },
  }

  return autoScroller

  function requestAnimation(now: number) {
    msSinceRequest = now
    // not tracked by util/settle: it runs for as long as the pointer stays near an edge
    requestAnimationFrame(animate)
  }

  function animate() {
    if (isAnimating) { // wasn't cancelled between animation calls
      let edge = computeBestEdge(
        pointerScreenX! + window.scrollX,
        pointerScreenY! + window.scrollY,
      )

      activeCache = edge?.scrollCache ?? null
      if (edge) {
        let now = getTime()
        handleSide(edge, (now - msSinceRequest) / 1000)
        requestAnimation(now)
      } else {
        isAnimating = false // will stop animation
      }
    }
  }

  function handleSide(edge: Edge, seconds: number) {
    let { scrollCache } = edge
    let invDistance = EDGE_THRESHOLD - edge.distance
    let velocity = // the closer to the edge, the faster we scroll
      ((invDistance * invDistance) / (EDGE_THRESHOLD * EDGE_THRESHOLD)) * // quadratic
      MAX_VELOCITY * seconds
    let sign = 1

    switch (edge.name) {
      case 'left':
        sign = -1
        // falls through
      case 'right':
        scrollCache.setScrollLeft(scrollCache.getScrollLeft() + velocity * sign)
        break

      case 'top':
        sign = -1
        // falls through
      case 'bottom':
        scrollCache.setScrollTop(scrollCache.getScrollTop() + velocity * sign)
        break
    }
  }

  // left/top are relative to document topleft
  function computeBestEdge(left: number, top: number): Edge | null {
    let bestSide: Edge | null = null

    for (let scrollCache of scrollCaches || []) {
      let rect = scrollCache.clientRect
      let leftDist = left - rect.left
      let rightDist = rect.right - left
      let topDist = top - rect.top
      let bottomDist = rect.bottom - top

      // completely within the rect?
      if (leftDist >= 0 && rightDist >= 0 && topDist >= 0 && bottomDist >= 0) {
        // Another scroll container may have moved this one since the drag started.
        if (scrollCache !== activeCache) {
          scrollCache.refreshPosition()
        }
        if (
          topDist <= EDGE_THRESHOLD && everMovedUp && scrollCache.canScrollUp() &&
          (!bestSide || bestSide.distance > topDist)
        ) {
          bestSide = { scrollCache, name: 'top', distance: topDist }
        }

        if (
          bottomDist <= EDGE_THRESHOLD && everMovedDown && scrollCache.canScrollDown() &&
          (!bestSide || bestSide.distance > bottomDist)
        ) {
          bestSide = { scrollCache, name: 'bottom', distance: bottomDist }
        }

        /*
        TODO: fix broken RTL scrolling. canScrollLeft always returning false
        https://github.com/fullcalendar/fullcalendar/issues/4837
        */
        if (
          leftDist <= EDGE_THRESHOLD && everMovedLeft && scrollCache.canScrollLeft() &&
          (!bestSide || bestSide.distance > leftDist)
        ) {
          bestSide = { scrollCache, name: 'left', distance: leftDist }
        }

        if (
          rightDist <= EDGE_THRESHOLD && everMovedRight && scrollCache.canScrollRight() &&
          (!bestSide || bestSide.distance > rightDist)
        ) {
          bestSide = { scrollCache, name: 'right', distance: rightDist }
        }
      }
    }

    return bestSide
  }
}

function buildCaches(scrollStartEl: HTMLElement): ScrollGeomCache[] {
  return queryScrollEls(scrollStartEl).map((el) => {
    if (el === window) {
      return new WindowScrollGeomCache()
    }
    return new ElementScrollGeomCache(el as HTMLElement)
  })
}

/*
The window and every internal scroller.
TODO: in the future, always have auto-scroll happen on element where current Hit came from
Ticket: https://github.com/fullcalendar/fullcalendar/issues/4593
*/
function queryScrollEls(scrollStartEl: HTMLElement): (Window | HTMLElement)[] {
  return [
    window,
    ...Array.prototype.slice.call(
      (scrollStartEl.getRootNode() as ParentNode).querySelectorAll(`.${classNames.internalScroller}`),
    ),
  ]
}
