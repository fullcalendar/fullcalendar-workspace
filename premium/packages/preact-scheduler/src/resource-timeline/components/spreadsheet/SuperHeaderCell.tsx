import { joinClassNames } from '@fullcalendar/preact/public-api'
import {
  CustomContent, generateClassName, useRenderHookEl, useViewContext,
} from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import { memo } from 'react'
import { ResourceColumnHeaderInfo } from '../../info-types'
import { ColHeaderRenderHooks } from '../../col-options'
import { ResourceIndent } from './ResourceIndent'
import { type AriaCellInput, buildAriaCellAttrs } from '../aria'

export interface SuperHeaderCellProps extends AriaCellInput {
  renderHooks: ColHeaderRenderHooks
  indent?: boolean
  indentWidth: number | undefined
  colSpan: number
}

/*
TODO: make more DRY with HeaderCell. Almost exactly the same except doesn't need resizer
*/
export const SuperHeaderCell = memo(function SuperHeaderCell(props: SuperHeaderCellProps) {
  let context = useViewContext()
  let { renderHooks } = props
  let renderProps: ResourceColumnHeaderInfo = { level: 1, view: context.viewApi }
  const renderHookEl = useRenderHookEl({
    classGenerator: renderHooks.headerClass,
    didMount: renderHooks.headerDidMount,
    willUnmount: renderHooks.headerWillUnmount,
    renderProps,
  })

  return (
    <div
      {...buildAriaCellAttrs(props)}
      role='columnheader'
      aria-colspan={props.colSpan}
      ref={renderHookEl.ref}
      className={joinClassNames(
        renderHookEl.className,
        classNames.liquid,
        classNames.noMargin,
        classNames.noPadding,
        classNames.flexCol,
        classNames.alignStart,
        classNames.borderlessX,
        classNames.borderlessY,
        classNames.crop,
      )}
    >
      <div
        className={joinClassNames(
          classNames.noShrink,
          classNames.whiteSpaceNoWrap,
          classNames.flexRow,
        )}
      >
        {props.indent && (
          <ResourceIndent
            level={1}
            indentWidth={props.indentWidth}
          />
        )}
        <CustomContent
          tag="div"
          className={generateClassName(renderHooks.headerInnerClass, renderProps)}
          renderProps={renderProps}
          generatorName="resourceColumnHeaderContent"
          generator={renderHooks.headerContent}
          fallback={renderHooks.headerDefault}
        />
      </div>
    </div>
  )
})
