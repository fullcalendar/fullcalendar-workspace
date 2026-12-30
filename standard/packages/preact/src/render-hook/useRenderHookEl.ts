import { type Ref, type RefObject } from 'react'
import {
  ClassNameGenerator, DidMountHandler, WillUnmountHandler, generateClassName,
} from './render-hook-types'
import { useForwardedElRef } from '../hooks/useForwardedElRef'
import { useMountHooks } from './useMountHooks'

export interface RenderHookElInput<RenderProps> {
  classGenerator: ClassNameGenerator<RenderProps> | undefined
  didMount: DidMountHandler<RenderProps> | undefined
  willUnmount: WillUnmountHandler<RenderProps> | undefined
  renderProps: RenderProps
  elRef?: Ref<HTMLElement> // also given the element
}

export interface RenderHookEl {
  elRef: RefObject<HTMLElement | null>
  className: string
  ref: (el: HTMLElement | null) => void // stable
}

/*
The outer element of a render-hook area: its *Class className, and a ref that runs its
*DidMount/*WillUnmount. Spread onto whatever element the caller renders. The ref also suits
<CustomContent>'s elRef, when the area's element is the content slot.
See planning/hook-toolkit-spec.md §6.4
*/
export function useRenderHookEl<RenderProps>(input: RenderHookElInput<RenderProps>): RenderHookEl {
  const [elRef, ref] = useForwardedElRef(input.elRef)

  useMountHooks(elRef, input.didMount, input.willUnmount, input.renderProps)

  return {
    elRef,
    className: generateClassName(input.classGenerator, input.renderProps),
    ref,
  }
}

export type PartHooks<Name extends string, Props> =
  Partial<Record<`${Name}Class`, ClassNameGenerator<Props>>> &
  Partial<Record<`${Name}DidMount`, DidMountHandler<Props>>> &
  Partial<Record<`${Name}WillUnmount`, WillUnmountHandler<Props>>>

// The class and lifecycle hooks for a named part, on view options or a button or column spec.
export function usePartEl<Name extends string, Props>(
  hooks: PartHooks<Name, Props>,
  name: Name,
  renderProps: Props,
  elRef?: Ref<HTMLElement>,
): RenderHookEl {
  const parts: PartHooks<string, Props> = hooks
  return useRenderHookEl({
    classGenerator: parts[`${name}Class`],
    didMount: parts[`${name}DidMount`],
    willUnmount: parts[`${name}WillUnmount`],
    renderProps,
    elRef,
  })
}
