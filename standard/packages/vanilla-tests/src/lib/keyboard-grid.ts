import { userEvent } from 'vitest/browser'
import { queryParts } from './models/events'
import { waitForSettle } from './settle'

/*
Moving through a grid with the keyboard
*/

export async function press(keys: string): Promise<void> {
  await userEvent.keyboard(keys)
  await waitForSettle()
}

export async function tab(shift = false): Promise<void> {
  await userEvent.tab({ shift })
  await waitForSettle()
}

// the grid's cells, each around a day's lane
export function getTimedLanes(root: HTMLElement): HTMLElement[] {
  return queryParts(root, 'dayLane').map((el) => el.closest<HTMLElement>('[role=gridcell]')!)
}

// all that the tab key would go to
export function getTabStops(root: HTMLElement): Element[] {
  return Array.from(root.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]'))
    .filter((el) => el.tabIndex >= 0)
}

// a cell's own text for screen readers, or otherwise what the element shows
export function describeFocus(): string {
  const el = document.activeElement as HTMLElement

  if (el === document.body) {
    return ''
  }
  if (el.matches('[role=gridcell], [role=rowheader]')) {
    const textEl = Array.from(el.querySelectorAll<HTMLElement>('*'))
      .find((el) => !el.children.length && el.textContent && getComputedStyle(el).clipPath === 'inset(50%)')
    return (textEl || el).textContent!
  }
  return el.textContent!
}
