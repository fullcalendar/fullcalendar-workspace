import {
  createElement, isValidElement, memo, useContext, useRef,
  type ReactNode, type CSSProperties, type Ref,
} from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { ContentGenerator } from './render-hook-types'
import { CustomRenderingContext, type CustomRenderingOptions } from '../context/granular-contexts'
import { useLatest } from '../hooks/useLatest'
import { useForwardedElRef } from '../hooks/useForwardedElRef'
import { guid } from '../util/misc'
import { isArraysEqual } from '../util/array'
import { isPropsEqualShallow, isPropsEqualWithMap } from '../util/object'
import { isNonHandlerPropsEqual } from '../options/merge'
import { ElAttrs } from './el-props'
import { RenderId } from './RenderId'
import { joinClassNames } from '../util/html'

export interface CustomContentProps<RenderProps> {
  tag: string
  className?: string
  style?: CSSProperties & Record<string, any>
  attrs?: ElAttrs
  elRef?: Ref<HTMLElement>
  renderProps: RenderProps
  revision?: number // needed if renderProps has a live `event` or `resource`. See getRevision
  generatorName: string | undefined // for Vue/Angular slots/templates, which win over `generator`
  generator?: ContentGenerator<RenderProps>
  fallback?: (renderProps: RenderProps) => ReactNode
}

/*
The slot a *Content render hook fills. Owns exactly one element. Memoized on its props (renderProps
shallowly), which keeps *Content call counts down. So it must not read ViewOptionsContext, which changes
with any option. Pair with useRenderHookEl for the area's *Class and mount hooks. See
planning/hook-toolkit-spec.md §6.3
*/
function CustomContentImpl<RenderProps>(props: CustomContentProps<RenderProps>) {
  const options = useContext(CustomRenderingContext)
  useContext(RenderId) // re-runs the generator when the vanilla Calendar or a connector bumps it

  // the ref callback must be stable, or React would detach and re-attach it on every commit
  const [elRef, handleEl] = useForwardedElRef(props.elRef)
  const committedElRef = useRef<HTMLElement | null>(null) // as of the last commit, for cleanup
  const idRef = useRef<string>(null)
  idRef.current ??= guid()
  const currentDomNodesRef = useRef<Node[]>([])
  const isCustomRenderingRef = useRef(false) // whether the UI-framework renders this element's content

  const { generator, fallback, renderProps } = props
  const attrs: ElAttrs = { ...props.attrs, ref: handleEl }
  let useFallback = false
  let innerContent: ReactNode | undefined
  let queuedDomNodes: Node[] = []
  let generatorMeta: any

  if (props.className || attrs.className) {
    attrs.className = joinClassNames(props.className, attrs.className)
  }
  if (props.style) {
    attrs.style = props.style
  }

  if (hasCustomRenderingHandler(props.generatorName, options)) {
    // A UI-framework slot/template for this part wins over the option, which isn't called.
    // Leave the element empty: triggerCustomRendering hands the slot to the framework.
    // NOTE: checked by the top-level name, so it also beats per-item content merged into
    // `generator` (see mergeContentInjectors)
  } else if (generator != null) {
    const res = typeof generator === 'function' ?
      (generator as (renderProps: RenderProps) => any)(renderProps) :
      generator

    if (res === true) {
      useFallback = true
    } else {
      const isObject = res && typeof res === 'object' // non-null

      if (isObject && ('html' in res)) {
        attrs.dangerouslySetInnerHTML = { __html: res.html }
      } else if (isObject && ('domNodes' in res)) {
        queuedDomNodes = Array.prototype.slice.call(res.domNodes)
      } else if (
        isObject
          ? isValidElement(res) // vdom node
          : typeof res !== 'function' // primitive value (like string or number)
      ) {
        innerContent = res as ReactNode
      } else {
        generatorMeta = res // an exotic object for handleCustomRendering (Vue/Angular)
      }
    }
  } else {
    useFallback = true
  }

  if (useFallback && fallback) {
    innerContent = fallback(renderProps)
  }

  // for the unmount cleanup, which must use the latest committed values, not the first render's
  const latestRef = useLatest({ options, generatorMeta, renderProps, generatorName: props.generatorName })

  // after every commit of this component
  useIsomorphicLayoutEffect(() => {
    const currentDomNodes = currentDomNodesRef.current

    if (!isArraysEqual(queuedDomNodes, currentDomNodes)) {
      for (const domNode of currentDomNodes) {
        (domNode as Element).remove()
      }
      for (const domNode of queuedDomNodes) {
        elRef.current.appendChild(domNode)
      }
      currentDomNodesRef.current = queuedDomNodes
    }

    committedElRef.current = elRef.current
    triggerCustomRendering(
      options, idRef.current, true, elRef.current, generatorMeta, renderProps, props.generatorName,
      isCustomRenderingRef,
    )
  })

  useIsomorphicLayoutEffect(() => () => {
    const latest = latestRef.current
    triggerCustomRendering(
      latest.options, idRef.current, false, committedElRef.current,
      latest.generatorMeta, latest.renderProps, latest.generatorName, isCustomRenderingRef,
    )
  }, [])

  return createElement(props.tag as any, attrs, innerContent)
}

/*
Does UI-framework provide custom way of rendering that does not use Preact VDOM
AND does the calendar's options define custom rendering?
AKA. Should we NOT render the default content?
*/
export function hasCustomRenderingHandler(
  generatorName: string | undefined,
  options: CustomRenderingOptions,
): boolean {
  return Boolean(
    options.handleCustomRendering &&
    generatorName &&
    options.customRenderingMetaMap?.[generatorName],
  )
}

function triggerCustomRendering<RenderProps>(
  options: CustomRenderingOptions,
  id: string,
  isActive: boolean,
  containerEl: HTMLElement,
  meta: any,
  renderProps: RenderProps,
  generatorName: string | undefined,
  isCustomRenderingRef: { current: boolean },
) {
  const { handleCustomRendering, customRenderingMetaMap } = options

  if (handleCustomRendering) {
    const generatorMeta = meta ?? customRenderingMetaMap?.[generatorName]
    const isCustomRendering = Boolean(isActive && generatorMeta)

    // also when the UI-framework rendered here before, so it removes its content: on unmount, or
    // when core renders instead, such as when the slot was removed
    if (isCustomRendering || isCustomRenderingRef.current) {
      handleCustomRendering({
        id,
        isActive: isCustomRendering,
        containerEl,
        generatorMeta,
        renderProps,
      })
      isCustomRenderingRef.current = isCustomRendering
    }
  }
}

const CUSTOM_CONTENT_PROP_EQUALITY = {
  renderProps: isPropsEqualShallow,
  attrs: (attrs0: ElAttrs | undefined, attrs1: ElAttrs | undefined) => (
    attrs0 && attrs1 ? isNonHandlerPropsEqual(attrs0, attrs1) : attrs0 === attrs1 // either can be absent
  ),
  style: isPropsEqualShallow,
}

export const CustomContent = memo(
  CustomContentImpl,
  (prevProps, nextProps) => isPropsEqualWithMap(prevProps, nextProps, CUSTOM_CONTENT_PROP_EQUALITY),
) as unknown as typeof CustomContentImpl // keeps the generic RenderProps parameter
