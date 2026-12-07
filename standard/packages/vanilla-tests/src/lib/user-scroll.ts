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
Resolves once scroll events on the element have stopped for `quietMs`, timed from the first scroll event,
not from the call: under load the wheel can land long after it's sent. If the element never scrolls, it
resolves after a longer wait, and the caller's assertions on the position fail rather than time out.
*/
function waitForScrollStop(scrollerEl: HTMLElement, quietMs: number): Promise<void> {
  return new Promise((resolve) => {
    let timeoutId: ReturnType<typeof setTimeout>

    function finish() {
      scrollerEl.removeEventListener('scroll', handleScroll)
      resolve()
    }

    function handleScroll() {
      clearTimeout(timeoutId)
      timeoutId = setTimeout(finish, quietMs)
    }

    scrollerEl.addEventListener('scroll', handleScroll)
    timeoutId = setTimeout(finish, quietMs * 4) // no scroll at all
  })
}
