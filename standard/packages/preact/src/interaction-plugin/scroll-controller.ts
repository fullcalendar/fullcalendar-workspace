/* eslint max-classes-per-file: "off" */

import { computeElIsRtl } from '../util/dom-manip'
import { convertRtlScrollX } from '../util/scroll-x'
import { pendingDragScroll } from '../util/drag-scroll'

/*
An object for getting/setting scroll-related information for an element.
Internally, this is done very differently for window versus DOM element,
so this object serves as a common interface.
*/
export abstract class ScrollController {
  abstract getScrollTop(): number
  abstract getScrollLeft(): number
  abstract setScrollTop(top: number): void
  abstract setScrollLeft(left: number): void
  abstract getClientWidth(): number
  abstract getClientHeight(): number
  abstract getScrollWidth(): number
  abstract getScrollHeight(): number

  getMaxScrollTop() {
    return this.getScrollHeight() - this.getClientHeight()
  }

  getMaxScrollLeft() {
    return this.getScrollWidth() - this.getClientWidth()
  }

  canScrollVertically() {
    return this.getMaxScrollTop() > 0
  }

  canScrollHorizontally() {
    return this.getMaxScrollLeft() > 0
  }

  canScrollUp() {
    return this.getScrollTop() > 0
  }

  canScrollDown() {
    return this.getScrollTop() < this.getMaxScrollTop()
  }

  canScrollLeft() {
    return this.getScrollLeft() > 0
  }

  canScrollRight() {
    return this.getScrollLeft() < this.getMaxScrollLeft()
  }
}

export class ElementScrollController extends ScrollController {
  el: HTMLElement
  private isRtl: boolean

  constructor(el: HTMLElement) {
    super()
    this.el = el
    this.isRtl = computeElIsRtl(el)
  }

  getScrollTop() {
    return this.el.scrollTop
  }

  getScrollLeft() {
    // Drag edges use physical distance from the left in both directions.
    return this.isRtl ? this.getMaxScrollLeft() - convertRtlScrollX(this.el.scrollLeft, this.el) : this.el.scrollLeft
  }

  setScrollTop(top: number) {
    const before = this.el.scrollTop
    this.el.scrollTop = top
    if (this.el.scrollTop !== before) {
      pendingDragScroll.add(this.el)
    }
  }

  setScrollLeft(left: number) {
    const before = this.el.scrollLeft
    if (this.isRtl) {
      this.el.scrollLeft = convertRtlScrollX(this.getMaxScrollLeft() - left, this.el)
    } else {
      this.el.scrollLeft = left
    }
    if (this.el.scrollLeft !== before) {
      pendingDragScroll.add(this.el)
    }
  }

  getScrollWidth() {
    return this.el.scrollWidth
  }

  getScrollHeight() {
    return this.el.scrollHeight
  }

  getClientHeight() {
    return this.el.clientHeight
  }

  getClientWidth() {
    return this.el.clientWidth
  }
}

export class WindowScrollController extends ScrollController {
  getScrollTop() {
    return window.scrollY
  }

  getScrollLeft() {
    return window.scrollX
  }

  setScrollTop(n: number) {
    window.scroll(window.scrollX, n)
  }

  setScrollLeft(n: number) {
    window.scroll(n, window.scrollY)
  }

  getScrollWidth() {
    return document.documentElement.scrollWidth
  }

  getScrollHeight() {
    return document.documentElement.scrollHeight
  }

  getClientHeight() {
    return document.documentElement.clientHeight
  }

  getClientWidth() {
    return document.documentElement.clientWidth
  }
}
