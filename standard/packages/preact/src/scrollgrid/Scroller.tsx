import { memoWithEquality, setRef } from '../util/vdom'
import { forwardRef, useState, type ComponentType, type ReactNode, type Ref } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { joinClassNames } from '../util/html'
import { ScrollerInterface } from './scroller-types'
import { createScrollListener, type ScrollListener } from './ScrollListener'
import classNames from '../styles.module.css'

export interface ScrollerProps {
  vertical?: boolean // won't show scrollbars if no overflow
  children?: ReactNode
  className?: string
}

/*
What the parent's ref gets, the same object for the scroller's lifetime
*/
export type ScrollerHandle = ScrollerInterface

export type Scroller = ScrollerHandle

/*
A vertical scroll container. Memoized on its props (shallowly). Its state, ref
callbacks and API live on one ScrollerState object, made once
*/
export const Scroller: ComponentType<ScrollerProps & { ref?: Ref<ScrollerHandle> }> = memoWithEquality(
  forwardRef<ScrollerHandle, ScrollerProps>(function Scroller(props, ref) {
    const [scroller] = useState(() => new ScrollerState())

    // the ref callbacks of this render's commit read this render's
    scroller.forwardedRef = ref

    // the parent's ref gets the scroller when its element attaches (handleEl), as early as a class
    // instance's ref did: before any enclosing element's ref callback, in both runtimes. A new ref prop
    // while mounted moves it
    useIsomorphicLayoutEffect(() => {
      scroller.syncForwardedRef()
    }, [ref])

    return (
      <div
        ref={scroller.handleEl}
        className={joinClassNames(
          props.className,
          classNames.noPadding,
          classNames.rel, // for absolutely-positioned children
          classNames.internalScroller,
        )}
        style={{
          // without 'hidden', the other axis would unintentionally have scrollbars too
          overflowX: props.vertical ? 'hidden' : undefined,
          overflowY: props.vertical ? 'auto' : undefined,
        }}
      >
        {props.children}
      </div>
    )
  }),
  {},
)

class ScrollerState implements ScrollerHandle {
  forwardedRef: Ref<ScrollerHandle> | undefined
  private attachedRef: Ref<ScrollerHandle> | undefined // the forwarded ref that has this
  private attachedRefCleanup: (() => void) | undefined // what a callback ref returned (React 19)

  private el?: HTMLDivElement
  private listener: ScrollListener

  handleEl = (el: HTMLDivElement | null) => {
    if (this.el) {
      this.el = null
      this.listener.destroy()
      this.detachForwardedRef()
    }

    if (el) {
      this.el = el
      this.listener = createScrollListener(el)
      this.syncForwardedRef()
    }
  }

  syncForwardedRef() {
    if (this.el && this.attachedRef !== this.forwardedRef) {
      this.detachForwardedRef()

      let ref = this.attachedRef = this.forwardedRef

      if (typeof ref === 'function') {
        // a callback ref may return its cleanup, called instead of the ref with null (React 19)
        let cleanup = (ref as (handle: ScrollerHandle | null) => unknown)(this)
        this.attachedRefCleanup = typeof cleanup === 'function' ? cleanup as () => void : undefined
      } else {
        setRef(ref, this)
      }
    }
  }

  private detachForwardedRef() {
    if (this.attachedRef) {
      let cleanup = this.attachedRefCleanup

      if (cleanup) {
        this.attachedRefCleanup = undefined
        cleanup()
      } else {
        setRef(this.attachedRef, null)
      }

      this.attachedRef = undefined
    }
  }

  // Public API
  // -----------------------------------------------------------------------------------------------

  get x(): number {
    return 0
  }

  get y(): number {
    return this.el ? this.el.scrollTop : 0
  }

  scrollTo({ y }: { x?: number, y?: number }): void {
    if (this.el && y != null) {
      this.el.scrollTop = y
    }
  }

  addScrollStartListener(handler: () => void): void {
    this.listener.emitter.on('scrollStart', handler)
  }

  removeScrollStartListener(handler: () => void): void {
    this.listener.emitter.off('scrollStart', handler)
  }

  addScrollEndListener(handler: (isDevice: boolean) => void): void {
    this.listener.emitter.on('scrollEnd', handler)
  }

  removeScrollEndListener(handler: (isDevice: boolean) => void): void {
    this.listener.emitter.off('scrollEnd', handler)
  }
}
