import { joinClassNames } from '@fullcalendar/preact/public-api'
import { BaseComponent, ContentContainer, generateClassName, hasCustomRenderingHandler } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import type { Ref } from 'react'
import { ResourceExpanderInfo } from '../../structs'

export interface ResourceExpanderProps {
  isExpanded: boolean
  onExpanderClick?: any // TODO type
  elRef?: Ref<HTMLElement>
  className?: string
}

export class ResourceExpander extends BaseComponent<ResourceExpanderProps> {
  render() {
    const { props } = this
    const { options } = this.context
    const classNameGenerator = options.resourceExpanderClass
    const contentGenerator = options.resourceExpanderContent
    const hasContent = Boolean(contentGenerator) ||
      hasCustomRenderingHandler('resourceExpanderContent', options) // a UI-framework slot/template

    const renderProps: ResourceExpanderInfo = {
      isExpanded: props.isExpanded,
    }

    return (
      <span
        aria-hidden // TODO: better a11y when doing roving tabindex
        className={joinClassNames(
          generateClassName(classNameGenerator, renderProps),
          classNames.flexRow,
          classNames.cursorPointer,
          classNames.selectNone, // prevent text-selecting cell underneath
          classNames.noMargin,
          props.className,
        )}
        onClick={props.onExpanderClick}
        ref={props.elRef}
      >
        {hasContent && (
          <ContentContainer<ResourceExpanderInfo>
            tag='span'
            style={{ display: 'contents' }}
            attrs={{ 'aria-hidden': true }}
            renderProps={renderProps}
            generatorName='resourceExpanderContent'
            customGenerator={contentGenerator}
          />
        )}
      </span>
    )
  }
}
