import { Emitter } from '../util/Emitter'
import { createDelayedRunner } from '../util/DelayedRunner'
import { config } from '../plugins/global-config'

// ms without scroll events after which a scroll has ended. Settable for tests
config.scrollEndWait = 500

export interface ScrollListener {
  emitter: Emitter<{
    scrollStart: (isDevice: boolean) => void
    scroll: (isDevice: boolean) => void
    scrollEnd: (isDevice: boolean) => void
  }>
  endScroll(): void
  destroy(): void
}

/*
Where scrolls come from, for a grid whose position isn't one element's
*/
export interface ScrollSource {
  watch: (handler: (isResize: boolean) => void) => () => void // replaces the element's own scroll events
  isScrollTarget: (el: Element) => boolean // whether pressing the element could scroll
}

// a closure so its private state minifies
export function createScrollListener(
  el: HTMLElement,
  source?: ScrollSource,
): ScrollListener {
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

  const unwatchScroll = source?.watch(handleAnyScroll)

  if (!source) {
    el.addEventListener('scroll', handleScroll, { passive: true })
  }
  el.addEventListener('wheel', handleWheel, { passive: true })
  el.addEventListener('mousedown', handleMouseDown)
  el.addEventListener('mouseup', handleMouseUp)
  el.addEventListener('touchstart', handleTouchStart, { passive: true })
  el.addEventListener('touchend', handleTouchEnd)

  return {
    emitter,
    endScroll,
    destroy() {
      unwatchScroll?.()
      el.removeEventListener('scroll', handleScroll, { passive: true } as AddEventListenerOptions)
      el.removeEventListener('wheel', handleWheel, { passive: true } as AddEventListenerOptions)
      el.removeEventListener('mousedown', handleMouseDown)
      el.removeEventListener('mouseup', handleMouseUp)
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

  function isScrollTarget(ev: Event) {
    return !source || source.isScrollTarget(ev.target as Element)
  }

  function getIsDevice() {
    return isWheel || isMouse || isTouch
  }

  // Handlers
  // ----------------------------------------------------------------------------------------------

  function handleScroll() {
    handleAnyScroll(false)
  }

  // the device doesn't cause what a new size does, even if it's down
  function handleAnyScroll(isResize: boolean) {
    isScrollRecent = true

    if (!isResize) {
      isMouse ||= isMouseDown
      isTouch ||= isTouchDown
      isWheel ||= isWheelRecent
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

  function handleMouseDown(ev: MouseEvent) {
    isMouseDown = isScrollTarget(ev)
  }

  function handleMouseUp() {
    isMouseDown = false
  }

  // will fire *before* the scroll event is fired (might not cause a scroll!)
  function handleTouchStart(ev: TouchEvent) {
    isTouchDown = isScrollTarget(ev)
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
