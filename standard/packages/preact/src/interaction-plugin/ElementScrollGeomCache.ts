import { computeInnerRect } from '../util/dom-geom'
import { ElementScrollController } from './scroll-controller'
import { ScrollGeomCache } from './ScrollGeomCache'

export class ElementScrollGeomCache extends ScrollGeomCache {
  constructor(el: HTMLElement) {
    super(new ElementScrollController(el))
  }

  computeClientRect() {
    return computeInnerRect((this.scrollController as ElementScrollController).el)
  }
}
