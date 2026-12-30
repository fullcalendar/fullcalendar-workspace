import { type RefObject, useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { DidMountHandler, WillUnmountHandler } from './render-hook-types'

/*
Calls a render hook's *DidMount/*WillUnmount for an element. Runs in a layout effect, after the
component's children have run theirs, so content a child <CustomContent> appends is already inside
the element. Call it after any hook whose layout effect it depends on. Remounts from Strict Mode and
<Activity> call willUnmount then didMount again. willUnmount gets the latest committed element, which
differs from didMount's when the tag changes (e.g. an event gaining a url becomes an <a>).
See planning/hook-toolkit-spec.md §6.2
*/
export function useMountHooks<RenderProps>(
  elRef: RefObject<HTMLElement | null>,
  didMount: DidMountHandler<RenderProps> | undefined,
  willUnmount: WillUnmountHandler<RenderProps> | undefined,
  renderProps: RenderProps,
): void {
  // Keep the element with the props of the same commit. React may detach it before cleanup.
  const latest = useRef<{
    el: HTMLElement | null
    didMount?: DidMountHandler<RenderProps>
    willUnmount?: WillUnmountHandler<RenderProps>
    renderProps: RenderProps
  }>(null)

  useIsomorphicLayoutEffect(() => {
    latest.current = { el: elRef.current, didMount, willUnmount, renderProps }
  })

  useIsomorphicLayoutEffect(() => {
    const { el, didMount, renderProps } = latest.current
    if (el) {
      didMount?.({ ...renderProps, el })
    }

    return () => {
      const { el, willUnmount, renderProps } = latest.current
      willUnmount?.({ ...renderProps, el })
    }
  }, [])
}
