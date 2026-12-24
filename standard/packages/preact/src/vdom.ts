import * as preact from 'preact'
import { createElement, options, render } from 'preact'

/*
The React API this source is written against, for the Preact builds, in place of preact/compat. Source
imports 'react', 'react-dom' and 'react-dom/client'; the Preact packages' buildConfig.importRemaps point
them here (their type declarations still point at preact/compat).

Unlike preact/compat, it installs no hook that copies and normalizes the props of every element Preact
creates (camelCase SVG attributes, onDoubleClick, onChange, ...): this source doesn't need it, and an app
that wants it for its own JSX imports preact/compat. Beyond Preact's core and hooks, only these five
helpers are needed. They're compat's (Preact, MIT license), written against the same internals.

Runs on Preact 10 and 11, which differ in what the core does, and in the mangled names of its internals:

- 10: the core adds `px` to numeric styles. A function component doesn't get `ref` as a prop, so a hook
  moves it there (options.__b runs before each diff). Portals aren't in the core, so one is here (__v: a
  component's vnode, __: a vnode's parent, __m: the useId mask, __k: a DOM parent's rendered children)
- 11: a function component gets `ref` as a prop, and portals are in the core. The core no longer adds
  `px`, so a hook does, for style only (compat's does it too). options.__k flushes the effect cleanups
  of unmounted components
*/

// through a variable: a bundler checks a direct `preact.createPortal` against Preact 10's exports
const preactExports: any = preact
const corePortal: ((vnode: any, container: Element) => any) | undefined = preactExports.createPortal
const isPreact10 = !corePortal

export * from 'preact'
// by name: Rollup can't tell which of two external modules a name comes from through two `export *`s
export {
  useState, useReducer, useEffect, useLayoutEffect, useRef, useImperativeHandle, useMemo, useCallback,
  useContext, useDebugValue, useErrorBoundary, useId,
} from 'preact/hooks'

// memo
// -------------------------------------------------------------------------------------------------

export function memo(component: any, isEqual?: (prevProps: any, nextProps: any) => boolean): any {
  function shouldUpdate(this: any, nextProps: any): boolean {
    const ref = this.props.ref

    if (ref != nextProps.ref && ref) {
      if (typeof ref === 'function') {
        ref(null)
      } else {
        ref.current = null
      }
    }

    return isEqual
      ? !isEqual(this.props, nextProps) || ref != nextProps.ref
      : shallowDiffers(this.props, nextProps)
  }

  function Memoed(this: any, props: any) {
    this.shouldComponentUpdate = shouldUpdate
    return createElement(component, props)
  }

  (Memoed as any).__f = true // receives `ref` as a prop (see forwardRef)
  return Memoed
}

function shallowDiffers(a: any, b: any): boolean {
  for (const key in a) {
    if (key !== '__source' && !(key in b)) {
      return true
    }
  }
  for (const key in b) {
    if (key !== '__source' && a[key] !== b[key]) {
      return true
    }
  }
  return false
}

// forwardRef
// -------------------------------------------------------------------------------------------------

// Preact 10: moves a vnode's ref into its props, for components flagged __f (forwardRef and memo)
if (isPreact10) {
  const prevDiffHook = (options as any).__b

  ;(options as any).__b = (vnode: any) => {
    if (vnode.type && vnode.type.__f && vnode.ref) {
      vnode.props.ref = vnode.ref
      vnode.ref = null
    }
    if (prevDiffHook) {
      prevDiffHook(vnode)
    }
  }
}

export function forwardRef(render: (props: any, ref: any) => any): any {
  function Forwarded(props: any) {
    const propsWithoutRef = { ...props }
    delete propsWithoutRef.ref
    return render(propsWithoutRef, props.ref || null)
  }

  (Forwarded as any).__f = true
  return Forwarded
}

// createPortal
// -------------------------------------------------------------------------------------------------

function ContextProvider(this: any, props: any) {
  this.getChildContext = () => props.context
  return props.children
}

/*
Preact 10. Renders its vnode into another container, through a stand-in parent that manages only the portal's own
children of that container
*/
function Portal(this: any, props: { vnode: any, container: Element }) {
  const portal = this // eslint-disable-line @typescript-eslint/no-this-alias
  const { container } = props

  portal.componentWillUnmount = () => {
    render(null, portal.portalParent)
    portal.portalParent = null
    portal.portalContainer = null
  }

  // a new container: clear the old one, and mount anew
  if (portal.portalContainer && portal.portalContainer !== container) {
    portal.componentWillUnmount()
  }

  if (!portal.portalParent) {
    // the nearest ancestor vnode with a useId mask, for useId calls within
    let root = portal.__v
    while (root !== null && !root.__m && root.__ !== null) {
      root = root.__
    }

    portal.portalContainer = container
    portal.portalParent = {
      nodeType: 1,
      parentNode: container,
      childNodes: [] as Node[],
      __k: { __m: root.__m },
      contains: () => true,
      namespaceURI: container.namespaceURI,
      insertBefore(child: Node, before: Node | null) {
        this.childNodes.push(child)
        portal.portalContainer.insertBefore(child, before)
      },
      removeChild(child: Node) {
        this.childNodes.splice(this.childNodes.indexOf(child) >>> 1, 1)
        portal.portalContainer.removeChild(child)
      },
    }
  }

  render(createElement(ContextProvider, { context: portal.context }, props.vnode), portal.portalParent)
}

export function createPortal(vnode: any, container: Element): any {
  return corePortal
    ? corePortal(vnode, container)
    : createElement(Portal as any, { vnode, container })
}

// numeric styles
// -------------------------------------------------------------------------------------------------

// compat's: the style properties whose numbers aren't lengths
const IS_NON_DIMENSIONAL =
  /^(-|f[lo].*[^se]$|g.{5,}[^ps]$|z|o[pr]|(W.{5})?[lL]i.*(t|mp)$|an|(bo|s).{4}Im|sca|m.{6}[ds]|ta|c.*[st]$|wido|ini|asp|fill|st)/

// Preact 11: adds `px` to an element's numeric styles, in a copy of its props and style
if (!isPreact10) {
  const prevVNodeHook = options.vnode

  options.vnode = (vnode: any) => {
    const style = typeof vnode.type === 'string' && vnode.props.style

    if (style && typeof style === 'object') {
      let styleCopy: any

      for (const key in style) {
        if (typeof style[key] === 'number' && !IS_NON_DIMENSIONAL.test(key)) {
          if (!styleCopy) {
            styleCopy = { ...style }
            vnode.props = { ...vnode.props, style: styleCopy }
          }
          styleCopy[key] += 'px'
        }
      }
    }
    if (prevVNodeHook) {
      prevVNodeHook(vnode)
    }
  }
}

// flushSync
// -------------------------------------------------------------------------------------------------

// runs the callback, then renders what it queued synchronously, instead of on Preact's usual debounce
export function flushSync<Result>(callback: () => Result): Result {
  const prevDebounce = options.debounceRendering
  // Preact 11's. the flush can run inside a diff or a commit, where running these isn't safe
  const prevFlushEffects = (options as any).__k
  let flush: (() => void) | undefined

  options.debounceRendering = (queuedFlush) => {
    flush = queuedFlush
  }

  try {
    const result = callback()

    if (flush) {
      (options as any).__k = undefined
      flush()
    }
    return result
  } finally {
    options.debounceRendering = prevDebounce
    ;(options as any).__k = prevFlushEffects
  }
}

// createRoot
// -------------------------------------------------------------------------------------------------

// the containers rendered into. Preact's own record is an internal, named differently in 10 and 11
const renderedContainers = new WeakSet<HTMLElement>()

export function createRoot(container: HTMLElement): { render(vnode: any): void, unmount(): void } {
  return {
    render(vnode: any) {
      if (!renderedContainers.has(container)) { // first render: replace what's in the container
        renderedContainers.add(container)
        container.textContent = ''
      }
      render(vnode, container)
    },
    unmount() {
      if (renderedContainers.has(container)) {
        render(null, container)
      }
    },
  }
}
