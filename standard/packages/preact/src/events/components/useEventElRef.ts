import { type Ref, useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../../hooks/useIsomorphicLayoutEffect'
import { EventRenderRange } from '../../event-segs/event-ranges'
import { DidMountHandler, WillUnmountHandler } from '../../render-hook/render-hook-types'
import { useMountHooks } from '../../render-hook/useMountHooks'
import { setRef } from '../../util/vdom'
import { setElEventRange } from './el-event-range'

/*
An event element's ref callback, stable. It gives the element its event range, which interactions read
back (el-event-range.ts), before the *DidMount hook runs, and hands the element to `forwardRef`. The
range is set in the callback too, so a new element (the tag switching between <div> and <a>) gets it at
once. Call it after any hook whose layout effect the mount hooks depend on, like a child <CustomContent>'s
*/
export function useEventElRef<RenderProps>(
  eventRange: EventRenderRange,
  didMount: DidMountHandler<RenderProps> | undefined,
  willUnmount: WillUnmountHandler<RenderProps> | undefined,
  renderProps: RenderProps,
  forwardRef?: Ref<HTMLElement>,
): (el: HTMLElement | null) => void {
  const elRef = useRef<HTMLElement | null>(null)

  // the ref callback must be stable, or React would detach and re-attach it on every commit.
  // assigned during render, because the ref callback runs during the commit
  const latestRef = useRef({ forwardRef, eventRange })
  latestRef.current = { forwardRef, eventRange }
  const handleElRef = useRef<(el: HTMLElement | null) => void>(null)
  handleElRef.current ??= (el: HTMLElement | null) => {
    elRef.current = el
    setRef(latestRef.current.forwardRef, el)

    if (el) {
      setElEventRange(el, latestRef.current.eventRange)
    }
  }

  useIsomorphicLayoutEffect(() => {
    if (elRef.current) {
      setElEventRange(elRef.current, eventRange)
    }
  }, [eventRange])

  useMountHooks(elRef, didMount, willUnmount, renderProps)

  return handleElRef.current
}
