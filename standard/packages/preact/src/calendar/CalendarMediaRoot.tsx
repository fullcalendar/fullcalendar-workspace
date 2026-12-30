import { getElEventRange } from '../events/components/el-event-range'
import { settleRequestAnimationFrame } from '../util/settle'
import { Emitter } from '../util/Emitter'
import classNames from '../styles.module.css'
import { CalendarListeners, CalendarOptions } from '../options/options'
import { useLatest } from '../hooks/useLatest'
import { useRef, useState, type ReactElement } from 'react'
import { joinClassNames } from '../util/html'
import { flushSyncWithSizeBatching } from '../layout/resize-observer'
import { generateClassName } from '../render-hook/render-hook-types'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'

export interface CalendarDisplayInfo {
  borderlessX: boolean
  borderlessTop: boolean
  borderlessBottom: boolean
}

export interface CalendarMediaRootProps {
  canPrint: boolean
  getRoot: () => HTMLElement
  emitter: Emitter<Required<CalendarListeners>>
  children?: (forPrint: boolean) => ReactElement
}

// whether the calendar renders for print, between the window's beforeprint and afterprint
export function CalendarMediaRoot(props: CalendarMediaRootProps) {
  const { emitter, canPrint } = props
  const getRoot = useLatest(props.getRoot)
  const restoreFocus = useRef<() => void>(null)
  const [forPrint, setForPrint] = useState(false)

  // layout timing, like the componentDidMount it replaces
  useIsomorphicLayoutEffect(() => {
    if (!canPrint) {
      return
    }
    const handleBeforePrint = () => {
      const root = getRoot.current()
      if (root) {
        restoreFocus.current ??= capturePrintFocus(root)
      }
      // The synchronous commit mounts print-only DOM during this beforeprint
      // task. Watchers registering during the bracket measure immediately, and
      // their layout recomputations settle in one batched drain before the
      // native event returns.
      flushSyncWithSizeBatching(() => {
        setForPrint(true)
      })
    }

    const handleAfterPrint = () => {
      // No synchronous commit needed: nothing else listens to _afterprint, and
      // the ordinary microtask-batched re-render restores the screen DOM before
      // the next paint. Screen watchers keep their async-first measurement.
      setForPrint(false)
    }

    emitter.on('_beforeprint', handleBeforePrint)
    emitter.on('_afterprint', handleAfterPrint)

    return () => {
      emitter.off('_beforeprint', handleBeforePrint)
      emitter.off('_afterprint', handleAfterPrint)
    }
  }, [emitter, canPrint])

  useIsomorphicLayoutEffect(() => {
    if (!forPrint && restoreFocus.current) {
      const restore = restoreFocus.current
      restoreFocus.current = null
      restore()
    }
  }, [forPrint])

  return props.children ? props.children(forPrint) : null
}

// Virtualized panes may remount different controls ahead of the focused
// booking. Match its occurrence and cell before using its local ordinal.
function capturePrintFocus(root: HTMLElement) {
  const scope = root.getRootNode() as Document | ShadowRoot
  const active = scope.activeElement as HTMLElement
  if (!active || !root.contains(active)) {
    return null
  }
  const selector = 'button, a[href], input, select, textarea, [tabindex]'
  const occurrence = getElEventRange(active)?.instance?.instanceId
  const resource = active.closest('[data-resource-id]')?.getAttribute('data-resource-id')
  const date = active.closest('[data-date]')?.getAttribute('data-date')
  function matches(el: HTMLElement) {
    return el.tagName === active.tagName &&
      getElEventRange(el)?.instance?.instanceId === occurrence &&
      el.closest('[data-resource-id]')?.getAttribute('data-resource-id') === resource &&
      el.closest('[data-date]')?.getAttribute('data-date') === date
  }
  const ordinal = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(matches).indexOf(active)
  return function restore(tries = 2) {
    if (ordinal >= 0 && root.isConnected && root.ownerDocument.activeElement === root.ownerDocument.body) {
      const target = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(matches)[ordinal]
      if (target) {
        target.focus({ preventScroll: true })
      } else if (tries) {
        settleRequestAnimationFrame(() => restore(tries - 1))
      }
    }
  }
}

export function computeRootClassName(options: CalendarOptions, forPrint: boolean): string {
  let borderlessX = options.borderlessX ?? options.borderless
  let borderlessTop = options.borderlessTop ?? options.borderless
  let borderlessBottom = options.borderlessBottom ?? options.borderless

  const calendarDisplayData: CalendarDisplayInfo = {
    borderlessX: Boolean(borderlessX),
    borderlessTop: Boolean(borderlessTop),
    borderlessBottom: Boolean(borderlessBottom),
  }

  return joinClassNames(
    options.scopeClass,
    generateClassName(options.class, calendarDisplayData),
    generateClassName(options.className, calendarDisplayData),
    classNames.borderBoxRoot,
    classNames.isolate,
    classNames.flexCol,
    forPrint ? classNames.calendarPrintRoot : classNames.calendarScreenRoot,
  )
}
