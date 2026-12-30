import { pendingDragScroll } from '../util/drag-scroll'
import { Emitter } from '../util/Emitter'
import { createDelayedRunner } from '../util/DelayedRunner'
import { config } from '../plugins/global-config'

// ms without scroll events after which a scroll has ended. Settable for tests
config.scrollEndWait = 500

/*
NOTE: detection is complicated (w/ touch and wheel) because ScrollerSyncer needs to know about it,
but are we sure we can't just ignore programmatic scrollTo() calls with a flag? and determine the
the scroll-master simply by who was the newest scroller? Does passive:true do things asynchronously?
*/
export interface ScrollListener {
  emitter: Emitter<{
    scrollStart: (isDevice: boolean) => void
    scroll: (isDevice: boolean) => void
    scrollEnd: (isDevice: boolean) => void
  }>
  endScroll(): void
  destroy(): void
}

// a closure so its private state minifies
export function createScrollListener(el: HTMLElement): ScrollListener {
  const emitter: ScrollListener['emitter'] = new Emitter()

  // scroll-end detection waits a long while (config.scrollEndWait), so tests don't wait on it by default
  const wheelWaiter = createDelayedRunner(handleWheelWait, /* isSettleUntracked = */ true)
  const scrollWaiter = createDelayedRunner(handleScrollWait, /* isSettleUntracked = */ true)

  let isScroll = false
  let isScrollRecent = false
  let isWheelRecent = false
  let isMouseDown = false // user currently has mouse down?
  let isTouchDown = false // user currently has finger down?

  // accumulated during scroll
  let isMouse = false
  let isTouch = false
  let isWheel = false

  el.addEventListener('scroll', handleScroll, { passive: true })
  el.addEventListener('wheel', handleWheel, { passive: true })
  el.addEventListener('mousedown', handleMouseDown)
  el.addEventListener('touchstart', handleTouchStart, { passive: true })
  el.addEventListener('touchend', handleTouchEnd)

  return {
    emitter,
    endScroll,
    destroy() {
      el.removeEventListener('scroll', handleScroll, { passive: true } as AddEventListenerOptions)
      el.removeEventListener('wheel', handleWheel, { passive: true } as AddEventListenerOptions)
      el.removeEventListener('mousedown', handleMouseDown)
      handleMouseUp()
      el.removeEventListener('touchstart', handleTouchStart, { passive: true } as AddEventListenerOptions)
      el.removeEventListener('touchend', handleTouchEnd)
    },
  }

  // Start / Stop
  // ----------------------------------------------------------------------------------------------

  function startScroll() {
    if (!isScroll) {
      isScroll = true
      emitter.trigger('scrollStart', getIsDevice())
    }
  }

  function endScroll() {
    if (isScroll) { // extra protection because might be called publicly
      scrollWaiter.clear() // (same)
      wheelWaiter.clear() // (same)

      isScroll = false
      isWheelRecent = false
      emitter.trigger('scrollEnd', getIsDevice())
      isMouse = false
      isTouch = false
      isWheel = false
    }
  }

  function getIsDevice() {
    return isWheel || isMouse || isTouch
  }

  // Handlers
  // ----------------------------------------------------------------------------------------------

  function handleScroll() {
    isScrollRecent = true

    if (pendingDragScroll.delete(el) || isMouseDown) {
      isMouse = true
    }
    if (isTouchDown) {
      isTouch = true
    }
    if (isWheelRecent) {
      isWheel = true
    }

    startScroll()
    emitter.trigger('scroll', getIsDevice())
    scrollWaiter.request(config.scrollEndWait)
  }

  function handleScrollWait() {
    isScrollRecent = false

    // only end the scroll if not currently touching.
    // if touching, the scrolling will end later, on touchend.
    if (!isTouchDown) {
      endScroll()
    }
  }

  // will fire *before* the scroll event is fired (might not cause a scroll!)
  function handleWheel() {
    isWheelRecent = true
    wheelWaiter.request(500)
  }

  function handleWheelWait() {
    isWheelRecent = false
  }

  function handleMouseDown() {
    isMouseDown = true
    // A drag can finish in another pane or outside the calendar.
    el.ownerDocument.defaultView?.addEventListener('mouseup', handleMouseUp, true)
    el.ownerDocument.defaultView?.addEventListener('blur', handleMouseUp)
  }

  function handleMouseUp() {
    isMouseDown = false
    el.ownerDocument.defaultView?.removeEventListener('mouseup', handleMouseUp, true)
    el.ownerDocument.defaultView?.removeEventListener('blur', handleMouseUp)
  }

  // will fire *before* the scroll event is fired (might not cause a scroll!)
  function handleTouchStart() {
    isTouchDown = true
  }

  function handleTouchEnd() {
    isTouchDown = false

    // if the user ended their touch, and the scroll area wasn't moving,
    // we consider this to be the end of the scroll
    // otherwise, wait for inertia to finish and handleScrollWait to fire
    if (!isScrollRecent) {
      endScroll()
    }
  }
}
