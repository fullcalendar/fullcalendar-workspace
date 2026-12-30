import { Emitter } from '../util/Emitter'
import { isArraysEqual } from '../util/array'
import type { Scroller } from './Scroller'
import type { ScrollerSyncerInterface } from './scroller-types'

export class ScrollerSyncer implements ScrollerSyncerInterface {
  private emitter: Emitter<{
    scrollStart: (isDevice: boolean) => void
    scroll: (isDevice: boolean, scroll: number) => void
    scrollEnd: (isDevice: boolean) => void
  }> = new Emitter()
  private scrollers: Scroller[] = []
  private destroyFuncs: (() => void)[] = []
  private masterScroller: Scroller
  private isPaused: boolean = false

  constructor(
    private isHorizontal = false,
  ) {}

  handleChildren(scrollers: Scroller[]): void {
    scrollers = scrollers.filter(Boolean)
    if (!isArraysEqual(this.scrollers, scrollers)) {
      const previous = this.scrollers
      const master = this.masterScroller
      const source = master && scrollers.includes(master)
        ? master
        : scrollers.find(scroller => previous.includes(scroller))
      if (master && !scrollers.includes(master)) {
        // The removed element can already be detached. Read the synced
        // position from a surviving pane during the end notification.
        if (source) {
          this.scrollers = scrollers.filter(scroller => previous.includes(scroller))
        }
        master.endScroll()
      }
      this.destroy()
      if (master && scrollers.includes(master)) {
        this.masterScroller = master
      }

      for (const scroller of scrollers) {
        if (source && !previous.includes(scroller)) {
          scroller.scrollTo(this.isHorizontal ? { x: source.x } : { y: source.y })
        }
        this.destroyFuncs.push(this.bindScroller(scroller))
        this.scrollers.push(scroller)
      }
    }
  }

  destroy() {
    for (let destroyFunc of this.destroyFuncs) {
      destroyFunc()
    }
    this.masterScroller = null
    this.destroyFuncs = []
    this.scrollers = []
  }

  get x() {
    const { scrollers, masterScroller } = this
    return (masterScroller || scrollers[0]).x
  }

  get y(): number {
    const { scrollers, masterScroller } = this
    return (masterScroller || scrollers[0]).y
  }

  scrollTo(scrollArg: { x?: number, y?: number }): void {
    this.isPaused = true // Not sure how this works, given that scroll handlers fire asynchronously
    const { scrollers } = this

    for (let scroller of scrollers) {
      scroller.scrollTo(scrollArg)
    }

    this.isPaused = false
  }

  addScrollListener(handler: (isDevice: boolean, scroll: number) => void): void {
    this.emitter.on('scroll', handler)
  }

  removeScrollListener(handler: (isDevice: boolean, scroll: number) => void): void {
    this.emitter.off('scroll', handler)
  }

  addScrollStartListener(handler: (isDevice: boolean) => void): void {
    this.emitter.on('scrollStart', handler)
  }

  removeScrollStartListener(handler: (isDevice: boolean) => void): void {
    this.emitter.off('scrollStart', handler)
  }

  addScrollEndListener(handler: (isDevice: boolean) => void): void {
    this.emitter.on('scrollEnd', handler)
  }

  removeScrollEndListener(handler: (isDevice: boolean) => void): void {
    this.emitter.off('scrollEnd', handler)
  }

  bindScroller(scroller: Scroller) {
    let { isHorizontal } = this

    const onScroll = (isDevice: boolean) => {
      if (!this.isPaused) {
        if (!this.masterScroller) {
          this.emitter.trigger('scrollStart', isDevice)
        }

        if (!this.masterScroller || (this.masterScroller !== scroller && isDevice)) {
          this.assignMaster(scroller)
        }

        if (this.masterScroller === scroller) { // dealing with current
          for (let otherScroller of this.scrollers) {
            if (otherScroller !== scroller) {
              if (isHorizontal) {
                // TODO: user raw scrollLeft for better performance. No normalization necessary
                otherScroller.scrollTo({ x: scroller.x })
              } else {
                otherScroller.scrollTo({ y: scroller.y })
              }
            }
          }

          this.emitter.trigger('scroll', isDevice, isHorizontal ? scroller.x : scroller.y)
        }
      }
    }

    const onScrollEnd = (isDevice: boolean) => {
      if (this.masterScroller === scroller) {
        this.masterScroller = null

        // Always pair with scrollStart, even if the scroll ended where it started, such as when
        // the browser clamps it after content shrinks. Listeners track scrolling state
        this.emitter.trigger('scrollEnd', isDevice)
      }
    }

    scroller.listener.emitter.on('scroll', onScroll)
    scroller.listener.emitter.on('scrollEnd', onScrollEnd)

    return () => {
      scroller.listener.emitter.off('scroll', onScroll)
      scroller.listener.emitter.off('scrollEnd', onScrollEnd)
    }
  }

  assignMaster(masterScroller: Scroller) {
    this.masterScroller = masterScroller

    for (let scroller of this.scrollers) {
      if (scroller !== masterScroller) {
        scroller.endScroll() // to prevent residual scrolls from reclaiming master
      }
    }
  }
}
