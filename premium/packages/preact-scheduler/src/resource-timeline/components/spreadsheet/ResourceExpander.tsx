import { joinClassNames } from '@fullcalendar/preact/public-api'
import { CustomContent, type GridTreeCell, generateClassName, hasCustomRenderingHandler, useViewOptions } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo, type Ref } from 'react'
import { ResourceExpanderInfo } from '../../info-types'

export interface ResourceExpanderProps extends Pick<GridTreeCell, 'expanded' | 'expanderProps'> {
  elRef?: Ref<HTMLElement>
  className?: string
}

const CONTENT_STYLE = { display: 'contents' }
const CONTENT_ATTRS = { 'aria-hidden': true }

export const ResourceExpander = memo(function ResourceExpander(props: ResourceExpanderProps) {
  const options = useViewOptions()
  const classNameGenerator = options.resourceExpanderClass
  const contentGenerator = options.resourceExpanderContent
  const hasContent = Boolean(contentGenerator) ||
    hasCustomRenderingHandler('resourceExpanderContent', options) // a UI-framework slot/template

  const renderProps: ResourceExpanderInfo = {
    isExpanded: props.expanded,
  }

  return (
    <span
      aria-hidden // its cell has the state, and expands with the Enter key
      data-fg-expander=''
      className={joinClassNames(
        generateClassName(classNameGenerator, renderProps),
        classNames.flexRow,
        classNames.cursorPointer,
        classNames.selectNone, // prevent text-selecting cell underneath
        classNames.noMargin,
        props.className,
      )}
      onClick={props.expanderProps?.onClick as (() => void) | undefined}
      ref={props.elRef}
    >
      {hasContent && (
        <CustomContent<ResourceExpanderInfo>
          tag='span'
          style={CONTENT_STYLE}
          attrs={CONTENT_ATTRS}
          renderProps={renderProps}
          generatorName="resourceExpanderContent"
          generator={contentGenerator}
        />
      )}
    </span>
  )
})
