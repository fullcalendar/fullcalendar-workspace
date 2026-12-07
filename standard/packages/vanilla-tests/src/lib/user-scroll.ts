import { config } from 'fullcalendar/protected-api'
import { getRectCenter, pointer } from './pointer'
import { waitForSettle } from './settle'

/*
Scrolls the scroller as the user would, with the mouse wheel over its center, and waits until
FullCalendar has recorded the scroll: it ends a user's scroll `config.scrollEndWait` after the last
scroll event, a long timer that waitForSettle() doesn't wait on.
The distance scrolled can differ from the wheel's delta, so read the scroller's position after.
*/
export async function wheelScroll(scrollerEl: HTMLElement, deltaY: number, deltaX = 0): Promise<void> {
  const scrollStopped = waitForScrollStop(scrollerEl, config.scrollEndWait + 200)
  await pointer.wheel(getRectCenter(scrollerEl.getBoundingClientRect()), deltaY, deltaX)
  await scrollStopped
  await waitForSettle()
}

/*
Resolves once scroll events on the element have stopped for `quietMs`, or `quietMs` after the call if
the element never scrolls (the caller's assertions on the position then fail, rather than time out).
*/
function waitForScrollStop(scrollerEl: HTMLElement, quietMs: number): Promise<void> {
  return new Promise((resolve) => {
    let timeoutId: ReturnType<typeof setTimeout>

    function restartTimer() {
      clearTimeout(timeoutId)
      timeoutId = setTimeout(() => {
        scrollerEl.removeEventListener('scroll', restartTimer)
        resolve()
      }, quietMs)
    }

    scrollerEl.addEventListener('scroll', restartTimer)
    restartTimer()
  })
}
