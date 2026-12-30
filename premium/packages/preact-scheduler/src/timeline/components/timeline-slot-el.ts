import classNames from '@fullcalendar/preact/protected-styles'

/*
Of the slots drawn in an element, which might only start at a later one
*/
export function getTimelineSlotEl(parentEl: HTMLElement, index: number, startIndex = 0): HTMLElement {
  return parentEl.querySelectorAll(
    `.${classNames.internalTimelineSlot}`,
  )[index - startIndex] as HTMLElement
}
