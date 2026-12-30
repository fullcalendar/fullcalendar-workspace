import { type Ref, type RefObject, useRef, useState } from 'react'
import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect'
import { setRef } from '../util/vdom'

/*
A stable ref callback for an element, which also hands the element to `forwardRef`. When
`forwardRef` changes, the old one is released (given null) and the new one gets the element.
Returns the element's ref object too
*/
export function useForwardedElRef<T = HTMLElement>(
  forwardRef: Ref<T> | undefined,
): [RefObject<T | null>, (el: T | null) => void] {
  const elRef = useRef<T | null>(null)
  const forwardedToRef = useRef<Ref<T> | undefined>(undefined) // the ref holding the element

  // assigned during render, because the ref callback runs during the commit, before layout effects
  const forwardRefRef = useRef(forwardRef)
  forwardRefRef.current = forwardRef

  const [handleEl] = useState(() => (el: T | null) => {
    elRef.current = el
    setRef(forwardedToRef.current, null)
    forwardedToRef.current = el ? forwardRefRef.current : undefined
    setRef(forwardedToRef.current, el)
  })

  // a new forwardRef for the same element, which doesn't call the ref callback again
  useIsomorphicLayoutEffect(() => {
    if (elRef.current && forwardedToRef.current !== forwardRef) {
      setRef(forwardedToRef.current, null)
      forwardedToRef.current = forwardRef
      setRef(forwardRef, elRef.current)
    }
  })

  return [elRef, handleEl]
}
