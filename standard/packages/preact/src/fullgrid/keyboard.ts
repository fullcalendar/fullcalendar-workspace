import { useRef } from 'react'
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'

const cellSelector = '[data-fg-cell]'
const itemSelector = '[data-fg-expander], [data-fg-item]'

function cells(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(cellSelector))
}

function row(el: HTMLElement) {
  return Number(el.dataset.fgCell)
}

function endRow(el: HTMLElement) {
  return row(el) + (Number(el.getAttribute('aria-rowspan')) || 1)
}

function col(el: HTMLElement) {
  return Number(el.getAttribute('aria-colindex'))
}

// A single stop among mounted cells. Never intercept Tab or scroll to
// discover more targets. Within a cell Enter goes in and Escape returns.
export function useGridKeyboard(managed: boolean) {
  const root = useRef<HTMLElement>(null)
  const active = useRef<HTMLElement>(null)
  const focusedItem = useRef<HTMLElement>(null)

  function select(cell: HTMLElement) {
    if (active.current && cell !== active.current) {
      active.current.tabIndex = -1
    }
    active.current = cell
    cell.tabIndex = 0
  }

  useIsomorphicLayoutEffect(() => {
    if (managed && root.current) {
      if (root.current.contains(active.current)) {
        select(active.current)
        const previous = focusedItem.current
        if (previous && !previous.isConnected) {
          focusedItem.current = null
          if (previous.ownerDocument.activeElement === previous.ownerDocument.body) {
            active.current.focus({ preventScroll: true })
          }
        }
      } else {
        const first = cells(root.current)
          .filter(el => !el.hasAttribute('aria-rowspan'))
          .sort((a, b) => row(a) - row(b) || col(a) - col(b))[0]
        if (first) {
          select(first)
        }
      }
    }
  })

  function onFocusCapture(ev: FocusEvent) {
    const cell = (ev.target as HTMLElement).closest<HTMLElement>(cellSelector)
    if (cell) {
      focusedItem.current = ev.target === cell ? null : ev.target as HTMLElement
      select(cell)
    }
  }

  function onBlurCapture(ev: FocusEvent) {
    if (ev.relatedTarget && !root.current?.contains(ev.relatedTarget as Node)) {
      focusedItem.current = null
    }
  }

  function onKeyDown(ev: KeyboardEvent) {
    const target = ev.target as HTMLElement
    const cell = target.closest<HTMLElement>(cellSelector)
    if (!cell || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) {
      return
    }
    const items = Array.from(cell.querySelectorAll<HTMLElement>(itemSelector))
    let next: HTMLElement | undefined
    const horizontal = ev.key === 'ArrowRight' || ev.key === 'ArrowLeft'
    const vertical = ev.key === 'ArrowDown' || ev.key === 'ArrowUp'
    let dir = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : -1
    if (horizontal && getComputedStyle(cell).direction === 'rtl') {
      dir *= -1
    }
    if (cell !== target) {
      if (ev.key === 'Escape') {
        next = cell
      } else if ((horizontal || vertical) && items.includes(target)) {
        next = items[items.indexOf(target) + dir]
      }
    } else if (ev.key === 'Enter' || ev.key === 'F2') {
      next = items[0]
    } else if (horizontal || vertical) {
      const axis = horizontal ? col : row
      next = cells(root.current)
        .filter(el => {
          const intersects = horizontal
            ? row(el) < endRow(cell) && row(cell) < endRow(el)
            : col(el) === col(cell)
          return intersects && dir * (axis(el) - axis(cell)) > 0
        })
        .sort((a, b) => dir * (axis(a) - axis(b)) || row(a) - row(b))[0]
    }
    if (next) {
      ev.preventDefault()
      next.focus()
    }
  }

  return { root, attrs: managed ? { onFocusCapture, onBlurCapture, onKeyDown } : {} }
}
