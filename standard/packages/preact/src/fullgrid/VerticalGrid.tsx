import { type ReactNode, type Ref } from 'react'
import { joinClassNames } from '../util/html'
import { Scroller } from './Scroller'
import classes from '../styles.module.css'

export interface VerticalGridProps {
  bounded: boolean
  header?: ReactNode
  stickyHeader?: boolean
  headerClass?: string
  dividerClass?: string
  fillerClass?: string
  endGutter?: number
  bodyClass?: string
  bodyRef?: Ref<Scroller>
  clientWidthRef?: Ref<number>
  clientHeightRef?: Ref<number>
  children?: ReactNode
}

interface SectionsProps extends VerticalGridProps {
  horizontal?: boolean
  headerRef?: Ref<Scroller>
  hideScrollbars?: boolean
}

// The native vertical scrollport owns the available body height. The header
// stays outside it and reserves the same trailing gutter as the body.
export function VerticalGrid(props: SectionsProps) {
  const { bounded, horizontal, endGutter } = props
  const header = (
    <>
      {props.header}
      {endGutter > 0 && (
        <div
          className={joinClassNames(props.fillerClass, classes.borderlessY, classes.borderlessEnd)}
          style={{ minWidth: endGutter }}
        />
      )}
    </>
  )

  return (
    <>
      {props.header != null && (
        <div className={joinClassNames(props.headerClass, classes.flexCol, props.stickyHeader && classes.tableHeaderSticky)}>
          {horizontal ? (
            <Scroller passive horizontal hideScrollbars className={classes.flexRow} ref={props.headerRef}>
              {header}
            </Scroller>
          ) : (
            <div className={classes.flexRow}>{header}</div>
          )}
          <div className={props.dividerClass} />
        </div>
      )}
      <Scroller
        vertical={bounded}
        horizontal={horizontal}
        hideScrollbars={props.hideScrollbars}
        className={joinClassNames(props.bodyClass, classes.flexCol, bounded && classes.liquid)}
        ref={props.bodyRef}
        clientWidthRef={props.clientWidthRef}
        clientHeightRef={props.clientHeightRef}
      >
        {props.children}
      </Scroller>
    </>
  )
}
