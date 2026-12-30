import type { ViewContext } from '../context/ViewContext'
import { createElement, memo, useMemo, type ReactNode, type Ref } from 'react'
import { ViewApi } from '../api/ViewApi'
import { generateClassName } from '../render-hook/render-hook-types'
import { ElProps } from '../render-hook/el-props'
import { useViewContext } from '../context/useViewContext'
import { useRenderHookEl } from '../render-hook/useRenderHookEl'
import { computeViewBorderless } from './view-borderless'
import { getIsHeightAuto } from '../scrollgrid/layout-options'
import type { ToolbarInput } from '../toolbar/toolbar-types'
import { joinClassNames } from '../util/html'

export interface ViewContainerProps extends Partial<ElProps> {
  children?: ReactNode
}

export interface ViewDisplayInfo {
  view: ViewApi
  borderlessX: boolean
  borderlessTop: boolean
  borderlessBottom: boolean
  options: {
    headerToolbar: ToolbarInput | false | undefined
    footerToolbar: ToolbarInput | false | undefined
  }
  isHeightAuto: boolean
}

export const ViewContainer = memo(function ViewContainer(props: ViewContainerProps) {
  const context = useViewContext()
  const renderProps = useViewDisplayInfo(context)
  const { className, ref } = useViewEl(context, renderProps, props.elRef)

  return createElement(
    props.tag || 'div',
    {
      ...props.attrs,
      ref,
      className: joinClassNames(props.className, className, props.attrs?.className) || undefined,
      style: props.style,
    },
    props.children,
  )
})

// Custom view content compares these props shallowly, so keep the nested options stable.
export function useViewDisplayInfo({ options, viewApi }: ViewContext): ViewDisplayInfo {
  const { headerToolbar, footerToolbar } = options
  return {
    view: viewApi,
    ...computeViewBorderless(options),
    options: useMemo(() => ({ headerToolbar, footerToolbar }), [headerToolbar, footerToolbar]),
    isHeightAuto: getIsHeightAuto(options),
  }
}

export function useViewEl(
  { options, viewSpec }: ViewContext,
  renderProps: ViewDisplayInfo,
  elRef?: Ref<HTMLElement>,
) {
  const { className, ref } = useRenderHookEl({
    classGenerator: options.viewClass,
    didMount: options.didMount || options.viewDidMount,
    willUnmount: options.willUnmount || options.viewWillUnmount,
    renderProps,
    elRef,
  })

  // Read view classes from their own layers to exclude the calendar root's className.
  const { optionDefaults, optionOverrides } = viewSpec
  return {
    ref,
    className: joinClassNames(
      className,
      generateClassName(optionDefaults.class, renderProps),
      generateClassName(optionDefaults.className, renderProps),
      generateClassName(optionOverrides.class, renderProps),
      generateClassName(optionOverrides.className, renderProps),
    ),
  }
}
