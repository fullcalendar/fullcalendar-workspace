import { KeyboardGridContext, GridFocusContext } from './context'
import { createElement, useContext, useRef, type ReactNode, type Ref } from 'react'
import { type PartHooks, usePartEl } from '../render-hook/useRenderHookEl'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { watchSize } from '../layout/resize-observer'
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

export function GridCell<Name extends string, Info>(props: GridCellProps<Name, Info>) {
  const managed = useContext(KeyboardGridContext)
  const focusClass = useContext(GridFocusContext)
  const isDiv = !props.tag || props.tag === 'div'
  const part = usePartEl(props.hooks, props.part, props.info, props.elRef)
  const attrs = {
    ...props.attrs,
    ...(managed && props.attrs['data-fg-cell'] != null && { tabIndex: -1 }),
    ref: part.ref,
    style: props.style ?? props.attrs.style,
    className: joinClassNames(part.className, isDiv && (focusClass || classes.gridFocus),
      classes.noMargin, classes.noPadding, props.className, props.attrs.className as string),
  }

  function render(inner?: Ref<HTMLDivElement>) {
    return createElement(props.tag || 'div', attrs, props.innerClass ? (
      <div ref={inner} className={props.innerClass} style={props.innerStyle}>
        {props.children}
      </div>
    ) : props.children)
  }

  if (isDiv && (props.heightRef || props.borderRef)) {
    return (
      <MeasuredCell
        outer={part.elRef}
        className={attrs.className}
        rowBorder={props.rowBorder}
        heightRef={props.heightRef}
        borderRef={props.borderRef}
        render={render}
      />
    )
  }
  return render()
}

interface MeasuredCellProps {
  outer: { current: HTMLElement | null }
  className: string
  rowBorder?: string
  heightRef?: Ref<number>
  borderRef?: Ref<number>
  render: (inner?: Ref<HTMLDivElement>) => ReactNode
}

// Measure the private, natural-size box. Read the actual edge in the same
// batch, so no offscreen copy runs content or lifecycle hooks. A merged
// column can draw its separator on the enclosing row instead of the cell.
function MeasuredCell(props: MeasuredCellProps) {
  const natural = useRef<number>(undefined)
  const report = useAfterSize(() => {
    const el = props.outer.current
    if (el) {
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
    report()
  }, [props.heightRef, props.borderRef, props.className, props.rowBorder, report])

  // Fixed-height cells can lose content space to a late stylesheet
  // without changing their border box or re-rendering the calendar.
  useIsomorphicLayoutEffect(() => {
    if (props.outer.current) {
      return watchSize(props.outer.current, report, false, true, true)
    }
  }, [props.outer, report])

  useIsomorphicLayoutEffect(() => () => {
    setRef(props.heightRef, null)
    setRef(props.borderRef, null)
  }, [props.heightRef, props.borderRef])

  return props.render(props.heightRef ? inner : undefined)
}
