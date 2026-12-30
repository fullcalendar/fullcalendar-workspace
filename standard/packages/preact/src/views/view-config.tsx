import { ViewContentInfo, ViewProps, buildViewContentDateProfile, buildViewContentDateSpan } from './view-props'
import { mapHash } from '../util/object'
import { type ComponentType, type FunctionComponent, Component, useMemo } from 'react'
import { ViewOptions } from '../options/options'
import { CustomContent } from '../render-hook/CustomContent'
import { useViewContext } from '../context/useViewContext'
import { useViewDisplayInfo, useViewEl } from './ViewContainer'
import { Duration } from '../datelib/duration'
import { memoWithEquality } from '../util/vdom'
import { ContentGenerator } from '../render-hook/render-hook-types'

/*
A view-config represents information for either:
A) creating a new instantiatable view class. in which case, supplied a class/type in addition to options, OR
B) options to customize an existing view, in which case only provides options.
*/

export type ViewComponent = Component<ViewProps> // an instance
export type ViewComponentType = ComponentType<ViewProps>

export type ViewConfigInput = ViewComponentType | ViewOptions
export type ViewConfigInputHash = { [viewType: string]: ViewConfigInput }

export interface ViewConfig {
  superType: string
  component: ViewComponentType | null
  rawOptions: ViewOptions
}

export type ViewConfigHash = { [viewType: string]: ViewConfig }

const viewComponents = new WeakSet<object>()

/*
A view's component from its body: memoized on its props (shallowly), and marked, so parseViewConfig
takes it as a view rather than as `content` given as `component`
*/
export function createViewComponent<Props extends ViewProps>(body: FunctionComponent<Props>): ComponentType<Props> {
  const component = memoWithEquality(body, {})
  viewComponents.add(component)
  return component as ComponentType<Props>
}

export function parseViewConfigs(inputs: ViewConfigInputHash): ViewConfigHash {
  return mapHash(inputs, parseViewConfig)
}

function parseViewConfig(input: ViewConfigInput): ViewConfig {
  // a component: a function, or a view component (React's memo() is an object)
  let rawOptions: ViewOptions = (typeof input === 'function' || viewComponents.has(input as object)) ?
    { component: input as ViewComponentType } :
    input as ViewOptions

  let { component } = rawOptions

  if (rawOptions.content) {
    component = createViewHookComponent(rawOptions.content)
  } else if (component && !viewComponents.has(component)) {
    // WHY?: people were using `component` property for `content`
    // TODO: converge on one setting name
    component = createViewHookComponent(component as any)
  }

  return {
    superType: rawOptions.type,
    component: component as any,
    rawOptions, // includes type and component too :(
  }
}

function createViewHookComponent(contentGenerator: ContentGenerator<ViewContentInfo>) {
  return function ViewHookComponent(viewProps: ViewProps) {
    const context = useViewContext()
    const { options, dateEnv } = context
    const { slotMinTime, slotMaxTime } = options
    const contentDateProfile = useMemo(
      () => buildViewContentDateProfile(viewProps.dateProfile, slotMinTime, slotMaxTime),
      [viewProps.dateProfile, slotMinTime, slotMaxTime],
    )
    const contentDateSelection = useMemo(
      () => buildViewContentDateSpan(viewProps.dateSelection, dateEnv.zone),
      [viewProps.dateSelection, dateEnv.zone],
    )
    const renderProps: ViewContentInfo = {
      // the "extra" props, for sliceEvents...
      ...viewProps,
      dateProfile: contentDateProfile,
      dateSelection: contentDateSelection,
      nextDayThreshold: options.nextDayThreshold as Duration,
      ...useViewDisplayInfo(context),
    }
    const { className, ref } = useViewEl(context, renderProps)

    return (
      <CustomContent
        tag="div"
        className={className}
        elRef={ref}
        renderProps={renderProps}
        generatorName={undefined}
        generator={contentGenerator}
      />
    )
  }
}
