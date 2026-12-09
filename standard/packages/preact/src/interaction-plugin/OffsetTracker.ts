import { getClippingParents, computeRect } from '../util/dom-geom'
import { computeElIsRtl } from '../util/dom-manip'
import { pointInsideRect, type Rect } from '../util/geom'
import { ElementScrollGeomCache } from './ElementScrollGeomCache'

/*
When created, it records the offset of an element (relative to the document topleft),
and continues to monitor scrolling, updating the cached coordinates if it needs to.
Does not access the DOM after creation, so highly performant.

Also keeps track of all scrolling/overflow:hidden containers that are parents of the given element
and an determine if a given point is inside the combined clipping rectangle.
*/
export interface OffsetTracker { // ElementOffsetTracker
  el: HTMLElement
  origRect: Rect
  isRtl: boolean
  computeLeft(): number
  computeTop(): number
  isWithinClipping(pageX: number, pageY: number): boolean
  destroy(): void
}

// a closure so its private state minifies
export function createOffsetTracker(el: HTMLElement): OffsetTracker {
  const origRect = computeRect(el)
  const isRtl = computeElIsRtl(el)

  // will work fine for divs that have overflow:hidden
  const scrollCaches = getClippingParents(el).map(
    (scrollEl) => new ElementScrollGeomCache(scrollEl, true), // listen=true
  )

  return {
    el,
    origRect,
    isRtl,

    computeLeft() {
      let left = origRect.left

      for (let scrollCache of scrollCaches) {
        left += scrollCache.origScrollLeft - scrollCache.getScrollLeft()
      }

      return left
    },

    computeTop() {
      let top = origRect.top

      for (let scrollCache of scrollCaches) {
        top += scrollCache.origScrollTop - scrollCache.getScrollTop()
      }

      return top
    },

    isWithinClipping(pageX, pageY) {
      let point = { left: pageX, top: pageY }

      for (let scrollCache of scrollCaches) {
        if (
          !isIgnoredClipping(scrollCache.getEventTarget()) &&
          !pointInsideRect(point, scrollCache.clientRect)
        ) {
          return false
        }
      }

      return true
    },

    destroy() {
      for (let scrollCache of scrollCaches) {
        scrollCache.destroy()
      }
    },
  }
}

// certain clipping containers should never constrain interactions, like <html> and <body>
// https://github.com/fullcalendar/fullcalendar/issues/3615
function isIgnoredClipping(node: EventTarget) {
  let tagName = (node as HTMLElement).tagName

  return tagName === 'HTML' || tagName === 'BODY'
}
