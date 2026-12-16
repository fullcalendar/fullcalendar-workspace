import { memo, createElement, type ReactNode, type ReactElement } from 'react'
import { ToolbarWidget, ButtonInfo, ButtonGroupInfo } from './toolbar-types'
import { joinClassNames } from '../util/html'
import { generateClassName } from '../render-hook/render-hook-types'
import { useViewOptions } from '../context/useGranularContexts'
import { useRenderHookEl } from '../render-hook/useRenderHookEl'
import { ViewOptionsRefined } from '../options/options'
import { ButtonIcon } from './ButtonIcon'
import { ToolbarElement } from './ToolbarElement'
import classNames from '../styles.module.css'

export interface ToolbarContent {
  title: string
  navUnit: string
  selectedButton: string
  isTodayEnabled: boolean
  isPrevEnabled: boolean
  isNextEnabled: boolean
}

export interface ToolbarSectionProps extends ToolbarContent {
  name: string
  widgetGroups: ToolbarWidget[][]
  titleId?: string
}

// shared, so a grouped button's ButtonInfo stays shallow-equal across renders and its icon isn't rerendered
const BUTTON_GROUP_WITH_SELECTION: ButtonGroupInfo = Object.freeze({ hasSelection: true })
const BUTTON_GROUP_WITHOUT_SELECTION: ButtonGroupInfo = Object.freeze({ hasSelection: false })

export const ToolbarSection = memo(function ToolbarSection(props: ToolbarSectionProps): any {
  let options = useViewOptions()
  let children = props.widgetGroups.map((widgetGroup) => renderWidgetGroup(widgetGroup, props, options))
  let layout = options.toolbarLayout

  return createElement(
    'div', {
      className: joinClassNames(
        generateClassName(options.toolbarSectionClass, { name: props.name, layout }),
        layout === 'wrap' && joinClassNames(
          classNames.noShrink,
          classNames.flexRow,
          classNames.alignCenter,
        ),
      ),
    },
    ...children, // spread, so no React key errors
  )
})

function renderWidgetGroup(widgetGroup: ToolbarWidget[], props: ToolbarSectionProps, options: ViewOptionsRefined): any {
  let children: ReactElement[] = []

  let isOnlyButtons = true
  let isOnlyView = true

  for (const widget of widgetGroup) {
    const { name, isView } = widget

    if (name === 'title') {
      isOnlyButtons = false
    } else if (!isView) {
      isOnlyView = false
    }
  }

  // two or more view buttons form a tablist. a tab must be in one, so a lone view button is a
  // toggle button instead, like a view button grouped with other buttons
  let isTablist = isOnlyButtons && isOnlyView && widgetGroup.length > 1

  for (let widget of widgetGroup) {
    let { name, customElement, buttonHint } = widget

    if (name === 'title') {
      children.push(
        <div
          role='heading'
          aria-level={options.headingLevel}
          id={props.titleId}
          className={joinClassNames(options.toolbarTitleClass)}
        >{props.title}</div>,
      )
    } else if (customElement) {
      children.push(
        <ToolbarElement name={name} content={customElement} />
      )
    } else {
      let isSelected = name === props.selectedButton
      let isDisabled =
        (!props.isTodayEnabled && name === 'today') ||
        (!props.isPrevEnabled && name === 'prev') ||
        (!props.isNextEnabled && name === 'next')

      let buttonDisplay = widget.buttonDisplay ?? options.buttonDisplay
      if (buttonDisplay === 'auto') {
        buttonDisplay = (widget.buttonIconContent || widget.buttonIconClass)
          ? 'icon'
          : 'text'
      }

      let inGroup = widgetGroup.length > 1 && isOnlyButtons
      let buttonGroup: ButtonGroupInfo | null = inGroup
        ? (isOnlyView ? BUTTON_GROUP_WITH_SELECTION : BUTTON_GROUP_WITHOUT_SELECTION)
        : null
      let renderProps: ButtonInfo = {
        name,
        text: widget.buttonText,
        isPrimary: widget.buttonIsPrimary,
        isSelected,
        isDisabled,
        isIconOnly: buttonDisplay === 'icon',
        buttonGroup,
      }

      let iconNode: ReactNode
      if (buttonDisplay !== 'text') {
        iconNode = (
          <ButtonIcon
            renderProps={renderProps}
            className={widget.buttonIconClass}
            contentGenerator={widget.buttonIconContent}
            fallbackGenerator={widget.buttonIconFallback}
          />
        )
      }

      let buttonContent = buttonDisplay === 'text'
        ? widget.buttonText
        : buttonDisplay === 'icon'
          ? iconNode
          : buttonDisplay === 'icon-text'
            ? (<>{iconNode}{widget.buttonText}</>)
            : (<>{widget.buttonText}{iconNode}</>) // text-icon

      children.push(
        <ToolbarButton
          widget={widget}
          renderProps={renderProps}
          attrs={{
            type: 'button',
            disabled: isDisabled,
            ...(
              isTablist
                ? { 'role': 'tab', 'aria-selected': isSelected }
                : widget.isView
                  ? { 'aria-pressed': isSelected }
                  : {} // not a toggle: prev, next, today and custom buttons
            ),
            'aria-label': typeof buttonHint === 'function'
              ? buttonHint(props.navUnit)
              : buttonHint,
            onClick: widget.buttonClick,
          }}
          className={joinClassNames(
            generateClassName(options.buttonClass, renderProps),
            !isDisabled && classNames.cursorPointer,
            inGroup && joinClassNames(
              isSelected ? classNames.z1 : classNames.z0,
              classNames.focusZ2, // to ensure focus-ring is raised
            ),
          )}
        >{buttonContent}</ToolbarButton>,
      )
    }
  }

  if (children.length > 1) {
    return createElement('div', {
      role: isTablist ? 'tablist' : undefined,
      'aria-label': isTablist ? options.viewChangeHint : undefined,
      className: joinClassNames(
        generateClassName(options.buttonGroupClass, { hasSelection: isOnlyView }),
        classNames.isolate,
      ),
    }, ...children)
  }

  return children[0]
}

interface ToolbarButtonProps {
  widget: ToolbarWidget
  renderProps: ButtonInfo
  attrs: Record<string, any>
  className: string
  children: ReactNode
}

function ToolbarButton({ widget, renderProps, attrs, className, children }: ToolbarButtonProps) {
  let renderHookEl = useRenderHookEl({
    classGenerator: widget.buttonClass,
    didMount: widget.buttonDidMount,
    willUnmount: widget.buttonWillUnmount,
    renderProps,
  })

  return (
    <button
      {...attrs}
      ref={renderHookEl.ref}
      className={joinClassNames(renderHookEl.className, className) || undefined}
    >{children}</button>
  )
}
