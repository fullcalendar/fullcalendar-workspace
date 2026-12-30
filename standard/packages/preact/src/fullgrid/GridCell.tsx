import { KeyboardGridContext, GridFocusContext } from './context'
import { createElement, useContext, useRef, type ReactNode, type Ref } from 'react'
import { type PartHooks, usePartEl } from '../render-hook/useRenderHookEl'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { useReportedSize } from '../layout/useReportedSize'
import { useAfterSize } from '../layout/useAfterSize'
import { joinClassNames } from '../util/html'
import { setRef } from '../util/vdom'
import classes from '../styles.module.css'

interface GridCellProps<Name extends string, Info> {
  part: Name
  hooks: PartHooks<Name, Info>
  info: Info
  tag?: 'div' | 'td' | 'th'
  elRef?: Ref<HTMLElement>
  style?: object
  attrs: Record<string, unknown>
  className?: string
  rowBorder?: string
  borderRef?: Ref<number>
  heightRef?: Ref<number>
  innerClass?: string
  innerStyle?: Record<string, string>
  children?: ReactNode
}

// Measure the private, natural-size box. Read the actual edge in the same
// batch, so no offscreen copy runs content or lifecycle hooks. A merged
// column can draw its separator on the enclosing row instead of the cell.
export function GridCell<Name extends string, Info>(props: GridCellProps<Name, Info>) {
  const managed = useContext(KeyboardGridContext)
  const focusClass = useContext(GridFocusContext)
  const outer = useRef<HTMLElement>(null)
  const natural = useRef<number>(undefined)
  const part = usePartEl(props.hooks, props.part, props.info, props.elRef ?? outer)
  const report = useAfterSize(() => {
    const el = outer.current
    if (el && !props.tag && (props.heightRef || props.borderRef)) {
      const border = parseFloat(getComputedStyle(props.rowBorder != null ? el.parentElement : el).borderBottomWidth)
      setRef(props.borderRef, border)
      if (natural.current != null) {
        setRef(props.heightRef, natural.current + border)
      }
    }
  })
  const inner = useReportedSize({
    watchHeight: Boolean(props.heightRef),
    onSize(_width, height) {
      natural.current = height
      report()
    },
  })
  useIsomorphicLayoutEffect(() => {
    if (!props.tag && (props.heightRef || props.borderRef)) {
      report()
    }
  }, [props.tag, props.heightRef, props.borderRef, part.className, props.className, props.rowBorder, report])

  useIsomorphicLayoutEffect(() => () => {
    setRef(props.heightRef, null)
    setRef(props.borderRef, null)
  }, [props.heightRef, props.borderRef])

  return createElement(props.tag || 'div', {
    ...props.attrs,
    ...(managed && props.attrs['data-fg-cell'] != null && { tabIndex: -1 }),
    ref: part.ref,
    style: props.style ?? props.attrs.style,
    className: joinClassNames(part.className, (!props.tag || props.tag === 'div') && classes.gridFocus, focusClass,
      classes.noMargin, classes.noPadding, props.className, props.attrs.className as string),
  }, props.innerClass ? (
    <div ref={props.heightRef ? inner : undefined} className={props.innerClass} style={props.innerStyle}>
      {props.children}
    </div>
  ) : props.children)
}
