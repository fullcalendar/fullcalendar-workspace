import type { Rect } from '../util/geom'
import { ScrollController } from './scroll-controller'

/*
Is a cache for a given element's scroll information (all the info that ScrollController stores)
in addition the "client rectangle" of the element.. the area within the scrollbars.
Ignores when the container is scrolled by someone else (for auto-scrolling during a drag).
*/
export abstract class ScrollGeomCache extends ScrollController {
  clientRect: Rect

  protected scrollController: ScrollController
  protected scrollTop: number
  protected scrollLeft: number
  protected scrollWidth: number
  protected scrollHeight: number
  protected clientWidth: number
  protected clientHeight: number

  constructor(scrollController: ScrollController) {
    super()
    this.scrollController = scrollController
    this.scrollTop = scrollController.getScrollTop()
    this.scrollLeft = scrollController.getScrollLeft()
    this.scrollWidth = scrollController.getScrollWidth()
    this.scrollHeight = scrollController.getScrollHeight()
    this.clientWidth = scrollController.getClientWidth()
    this.clientHeight = scrollController.getClientHeight()
    this.clientRect = this.computeClientRect() // do last in case it needs cached values
  }

  abstract computeClientRect(): Rect

  getScrollTop() {
    return this.scrollTop
  }

  getScrollLeft() {
    return this.scrollLeft
  }

  setScrollTop(top: number) {
    this.scrollController.setScrollTop(top)

    // we are not relying on the element to normalize out-of-bounds scroll values
    // so we need to sanitize ourselves
    this.scrollTop = Math.max(Math.min(top, this.getMaxScrollTop()), 0)

    this.handleScrollChange()
  }

  setScrollLeft(top: number) {
    this.scrollController.setScrollLeft(top)

    // we are not relying on the element to normalize out-of-bounds scroll values
    // so we need to sanitize ourselves
    this.scrollLeft = Math.max(Math.min(top, this.getMaxScrollLeft()), 0)

    this.handleScrollChange()
  }

  getClientWidth() {
    return this.clientWidth
  }

  getClientHeight() {
    return this.clientHeight
  }

  getScrollWidth() {
    return this.scrollWidth
  }

  getScrollHeight() {
    return this.scrollHeight
  }

  handleScrollChange() {
  }
}
