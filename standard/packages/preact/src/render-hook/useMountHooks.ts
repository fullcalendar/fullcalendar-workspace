import { type RefObject, useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { DidMountHandler, WillUnmountHandler } from './render-hook-types'
import { useLatest } from '../hooks/useLatest'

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
  const latestRef = useLatest({ didMount, willUnmount, renderProps })
  // kept, because React might have detached the ref by cleanup time
  const committedElRef = useRef<HTMLElement | null>(null)

  useIsomorphicLayoutEffect(() => {
    committedElRef.current = elRef.current
  })

  useIsomorphicLayoutEffect(() => {
    const el = elRef.current

    if (el) {
      const { didMount, renderProps } = latestRef.current
      didMount?.({ ...renderProps, el })
    }

    return () => {
      const { willUnmount, renderProps } = latestRef.current
      willUnmount?.({ ...renderProps, el: committedElRef.current })
    }
  }, [])
}
