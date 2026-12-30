import { joinClassNames } from '@fullcalendar/preact/public-api'
import { CustomContent, generateClassName, hasCustomRenderingHandler, useViewContext, setRef, useStableCallback } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { KeyboardGridContext } from '@fullcalendar/preact/fullgrid/two-axis'
import { expanderProps } from '@fullcalendar/preact/fullgrid/tree'
import { memo, useContext, type Ref } from 'react'
import { ResourceExpanderInfo } from '../../info-types'

export interface ResourceExpanderProps {
  isExpanded: boolean
  entityKey?: string
  label?: string
  elRef?: Ref<HTMLElement>
  className?: string
}

// A stock button reset also applies to this noninteractive copy, while
// Tailwind Preflight only sets appearance on real buttons.
const INERT_STYLE = { appearance: 'none' } as const
const CONTENT_STYLE = { display: 'contents' }
const CONTENT_ATTRS = { 'aria-hidden': true }

export const ResourceExpander = memo(function ResourceExpander(props: ResourceExpanderProps) {
  const { options, dispatch } = useViewContext()
  const managed = useContext(KeyboardGridContext)
  const classNameGenerator = options.resourceExpanderClass
  const contentGenerator = options.resourceExpanderContent
  const hasContent = Boolean(contentGenerator) ||
    hasCustomRenderingHandler('resourceExpanderContent', options) // a UI-framework slot/template

  const renderProps: ResourceExpanderInfo = {
    isExpanded: props.isExpanded,
  }

  const className = joinClassNames(
    generateClassName(classNameGenerator, renderProps),
    classNames.flexRow,
    classNames.cursorPointer,
    classNames.selectNone,
    classNames.noMargin,
    props.className,
  )
  const icon = hasContent && (
    <CustomContent<ResourceExpanderInfo>
      tag="span"
      style={CONTENT_STYLE}
      attrs={CONTENT_ATTRS}
      renderProps={renderProps}
      generatorName="resourceExpanderContent"
      generator={contentGenerator}
    />
  )

  const handleProbe = useStableCallback((el: HTMLElement | null) => {
    if (el) {
      el.setAttribute('inert', '')
    }
    setRef(props.elRef, el)
  })

  // The offscreen sizing copy and printed icons have no interactive descendants.
  if (!props.entityKey) {
    return (
      <span
        aria-hidden
        ref={handleProbe}
        style={INERT_STYLE}
        className={className}
      >
        {icon}
      </span>
    )
  }

  const button = expanderProps(props.isExpanded, managed, isExpanded => {
    dispatch({ type: 'SET_RESOURCE_ENTITY_EXPANDED', id: props.entityKey, isExpanded })
  })
  return (
    <button {...button} aria-label={props.label} className={className}>
      {icon}
    </button>
  )
})
