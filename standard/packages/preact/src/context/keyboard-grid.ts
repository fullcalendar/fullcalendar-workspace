import { createContext, useContext } from 'react'
import { PlainMs } from '../datelib/marker'
import { buildDateStr } from '../views/nav-link'
import { ViewContext } from './ViewContext'

/*
Whether the content is in cells that the arrow keys move between. Such a grid is one tab stop, so its
events and more-links aren't. The Enter key goes into a cell, and the arrow keys go through what's there
*/
export const KeyboardGridContext = createContext(false)

// for screen readers, because a cell can be empty, and focus can go there without passing its column's header
export function buildDayCellText(context: ViewContext, date: PlainMs, label: string | undefined): string {
  const dateStr = buildDateStr(context, date)

  return label ? `${label}, ${dateStr}` : dateStr
}

export function useInKeyboardGrid(): boolean {
  return useContext(KeyboardGridContext)
}
