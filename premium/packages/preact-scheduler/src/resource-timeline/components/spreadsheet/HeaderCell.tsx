import { createRef, type Ref } from 'react'
import { joinClassNames } from '@fullcalendar/preact/public-api'
import { BaseComponent, ContentContainer, generateClassName, setRef, watchHeight } from '@fullcalendar/preact/protected-api'
import classNames from '@fullcalendar/preact/protected-styles'
import type { ProcessedColSpec } from '../../col-options'
import { ResourceColumnHeaderInfo } from '../../structs'
import { ResourceIndent } from './ResourceIndent'
import { type AriaCellInput, buildAriaCellAttrs } from '../../aria'

export interface HeaderCellProps extends AriaCellInput {
  colSpec: ProcessedColSpec
  resizer: boolean
  indent?: boolean
  borderStart: boolean

  // refs
  resizerElRef?: Ref<HTMLDivElement>
  innerHeightRef?: Ref<number>

  // size
  width: number | undefined
  indentWidth: number | undefined
  forPrint?: boolean
}

export class HeaderCell extends BaseComponent<HeaderCellProps> {
  // ref
  private innerElRef = createRef<HTMLDivElement>()

  // internal
  private _isUnmounting: boolean
  private disconnectInnerHeight?: () => void

  render() {
    let { props, context } = this
    let { colSpec, forPrint } = props
    let renderProps: ResourceColumnHeaderInfo = {
      level: 0,
      field: colSpec.field || 'title', // as for the column's cells
      index: colSpec.index,
      view: context.viewApi,
    }

    // need empty inner div for abs positioning for resizer
    return (
      <ContentContainer
        tag={forPrint ? 'th' : 'div'}
        attrs={{
          ...buildAriaCellAttrs(props),
          role: 'columnheader',
        }}
        className={joinClassNames(
          forPrint && context.options.resourceHeaderRowClass,
          classNames.noMargin,
          classNames.noPadding,
          !forPrint && classNames.flexCol,
          classNames.borderlessY,
          classNames.borderlessEnd,
          !props.borderStart && classNames.borderlessStart,
          classNames.rel, // for resizer abs positioning
          // cannot crop because resizer is allowed to bleed out
        )}
        style={forPrint ? undefined : {
          minWidth: 0,
          width: props.width,
        }}
        renderProps={renderProps}
        generatorName="resourceColumnHeaderContent"
        customGenerator={colSpec.headerContent}
        defaultGenerator={colSpec.headerDefault}
        classNameGenerator={colSpec.headerClass}
        didMount={colSpec.headerDidMount}
        willUnmount={colSpec.headerWillUnmount}
      >
        {(InnerContent) => (
          <>
            <div
              className={joinClassNames(
                classNames.crop, // must crop instead of outer
                classNames.flexCol,
                classNames.alignStart,
              )}
            >
              <div
                ref={this.innerElRef}
                className={joinClassNames(
                  classNames.noShrink,
                  classNames.whiteSpaceNoWrap,
                  classNames.flexRow,
                )}
              >
                {this.props.indent && (
                  <ResourceIndent
                    level={1}
                    indentWidth={props.indentWidth}
                  />
                )}
                <InnerContent
                  tag="div"
                  className={generateClassName(colSpec.headerInnerClass, renderProps)}
                />
              </div>
            </div>
            {props.resizer && !forPrint && (
              <div
                ref={props.resizerElRef}
                className={joinClassNames(
                  generateClassName(colSpec.headerResizerClass, renderProps),
                  classNames.z1,
                  classNames.cursorColResizer,
                )}
              />
            )}
          </>
        )}
      </ContentContainer>
    )
  }

  componentDidMount(): void {
    this._isUnmounting = false
    const innerEl = this.innerElRef.current

    this.disconnectInnerHeight = watchHeight(innerEl, (height) => {
      if (this._isUnmounting) return
      setRef(this.props.innerHeightRef, height)
    })
  }

  componentWillUnmount(): void {
    this._isUnmounting = true
    this.disconnectInnerHeight()
    setRef(this.props.innerHeightRef, null)
  }
}
