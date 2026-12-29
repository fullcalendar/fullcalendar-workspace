import { CalendarInteraction } from '../plugins/plugin-types'
import { ViewProps } from '../views/view-props'
import { Toolbar } from '../toolbar/Toolbar'
import { HitTargetRegistry } from '../interactions/HitTargetRegistry'
import classNames from '../styles.module.css'
import { Fragment, useMemo, useRef, useState } from 'react'
import { CalendarData, CalendarToolbarProps } from '../store/data-types'
import { CssDimValue, getIsHeightAuto } from '../scrollgrid/layout-options'

import { joinClassNames } from '../util/html'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { buildViewContext, ViewContextType } from '../context/ViewContext'
import {
  buildCustomRenderingOptions,
  CustomRenderingContext,
  DateEnvContext,
  ViewOptionsContext,
} from '../context/granular-contexts'
import { memoWithEquality } from '../util/vdom'

export interface CalendarInnerProps extends CalendarData {
  forPrint: boolean
  baseId: string
}

// hook for public api
export interface CalendarContentProps extends CalendarData {
  toolbarProps: CalendarToolbarProps
  forPrint: boolean
}

// The toolbars and the view, inside the view contexts.
export const CalendarInner = memoWithEquality(function CalendarInner(props: CalendarInnerProps) {
  const propsRef = useRef(props)
  propsRef.current = props // hit targets that the children register in this render's commit read it

  const [hitTargets] = useState(() => new HitTargetRegistry(() => propsRef.current.pluginHooks.componentInteractions))
  const mounted = useRef<{ props: CalendarInnerProps, interactions: CalendarInteraction[] } | null>(null)

  // layout timing, as before: mount, then every update
  useIsomorphicLayoutEffect(() => {
    const prev = mounted.current
    const interactions = prev
      ? prev.interactions
      : props.pluginHooks.calendarInteractions.map((CalendarInteractionClass) => new CalendarInteractionClass(props))
    mounted.current = { props, interactions }

    // before callbacks like datesSet, so the controller receives them, and so they can replace it
    props.syncController(props.calendarOptions.controller)

    let { propSetHandlers } = props.pluginHooks
    for (let propName in propSetHandlers) {
      if (!prev || props[propName] !== prev.props[propName]) {
        propSetHandlers[propName](props[propName], props)
      }
    }

    if (!prev) {
      for (let init of props.pluginHooks.contextInit) {
        init(props)
      }
    }
  })

  useIsomorphicLayoutEffect(() => () => {
    for (let interaction of mounted.current?.interactions || []) {
      interaction.destroy()
    }
    mounted.current = null // a remount (Strict Mode, <Activity>) mounts again
    propsRef.current.emitter.trigger('_unmount')
  }, [])

  const { toolbarConfig, options, pluginHooks, viewSpec, toolbarProps } = props
  const viewTitleId = props.baseId + 'title'

  let viewHeight: CssDimValue | undefined
  let viewHeightLiquid = false
  let viewAspectRatio: number | undefined

  if (props.forPrint || getIsHeightAuto(options)) {
    // Let the content determine the height.
  } else if (options.height != null) {
    viewHeightLiquid = true
  } else if (options.contentHeight != null) {
    viewHeight = options.contentHeight
  } else {
    viewAspectRatio = Math.max(options.aspectRatio, 0.5) // prevent from getting too tall
  }

  const contextArgs = [
    props.viewSpec,
    props.viewApi,
    props.options,
    props.dateProfileGenerator,
    props.dateEnv,
    props.nowManager,
    props.pluginHooks,
    props.dispatch,
    props.getCurrentData,
    props.emitter,
    props.calendarApi,
    props.baseId,
    props.calendarOptions.scopeClass || '',
    hitTargets,
  ] as const
  const viewContext = useMemo(() => buildViewContext(...contextArgs), contextArgs)
  const customRenderingOptions = useMemo(
    () => buildCustomRenderingOptions(options.handleCustomRendering, options.customRenderingMetaMap),
    [options.handleCustomRendering, options.customRenderingMetaMap],
  )
  const transformers = useMemo(
    () => pluginHooks.viewPropsTransformers.map((Transformer) => new Transformer()),
    [pluginHooks.viewPropsTransformers],
  )

  let viewProps: ViewProps = {
    className: joinClassNames(
      (viewHeightLiquid || viewHeight) && classNames.liquid,
      viewAspectRatio != null && classNames.fill,
      classNames.internalView,
    ),
    dateProfile: props.dateProfile,
    businessHours: props.businessHours,
    eventStore: props.renderableEventStore, // !
    eventUiBases: props.eventUiBases,
    dateSelection: props.dateSelection,
    eventSelection: props.eventSelection,
    eventDrag: props.eventDrag,
    eventResize: props.eventResize,
    forPrint: props.forPrint,
    labelId: toolbarConfig.header && toolbarConfig.header.hasTitle ? viewTitleId : undefined,
    labelStr: toolbarConfig.header && toolbarConfig.header.hasTitle ? undefined : toolbarProps.title,
  }

  for (let transformer of transformers) {
    Object.assign(
      viewProps,
      transformer.transform(viewProps, props),
    )
  }

  let ViewComponent = viewSpec.component
  // the facade, then its parts (granular-contexts.ts)
  return (
    <ViewContextType.Provider value={viewContext}>
      <DateEnvContext.Provider value={props.dateEnv}>
        <ViewOptionsContext.Provider value={props.options}>
          <CustomRenderingContext.Provider value={customRenderingOptions}>
            {toolbarConfig.header && (
              <Toolbar
                model={toolbarConfig.header}
                isHeader={true}
                titleId={viewTitleId}
                {...props.toolbarProps}
              />
            )}
            <div // wrapper needed for containing license message
              className={joinClassNames(
                classNames.flexCol,
                classNames.rel,

                // prevents browsers' "scroll anchoring behavior", which cause scroll thrashing
                // when clicking "Next" for month-view, because rows would flex-grow while other rows
                // temporarily removed. This behavior probably universally unhelpful for our uses,
                // esp with virtualization, but maybe in future put on more specific row-based parents
                classNames.overflowAnchorNone,

                // workaround for Safari pushing content area extremely wide after returning from
                // print-view. probably a good idea regardless, to circumvent 'auto' dimentions
                classNames.minHeight0,

                viewHeightLiquid && classNames.liquid,
              )}
              style={{
                height: viewHeight,
                aspectRatio: viewAspectRatio != null ? String(viewAspectRatio) : undefined,
              }}
            >
              <ViewComponent {...viewProps} />
              {pluginHooks.viewContainerAppends.map((append, i) => (
                <Fragment key={i}>{append(props)}</Fragment>
              ))}
            </div>
            {toolbarConfig.footer && (
              <Toolbar
                model={toolbarConfig.footer}
                isHeader={false}
                {...props.toolbarProps}
              />
            )}
          </CustomRenderingContext.Provider>
        </ViewOptionsContext.Provider>
      </DateEnvContext.Provider>
    </ViewContextType.Provider>
  )
}, {})
