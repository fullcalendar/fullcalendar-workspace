/*
Synthetic mouse events for the DOM snapshot fixtures, as jQuery's simulate plugin dispatched them under
Karma: same event types, targets and coordinates. FullCalendar's dragging listens to plain mouse events,
so these drive it without a real pointer, and the recorded DOM stays comparable to Karma-era recordings.
*/

export interface ClientPoint {
  clientX: number
  clientY: number
}

export function simulateMouse(
  target: EventTarget,
  type: 'mousedown' | 'mousemove' | 'mouseup' | 'click',
  point: ClientPoint = { clientX: 1, clientY: 1 }, // jQuery simulate's defaults
): void {
  target.dispatchEvent(new MouseEvent(type, {
    bubbles: true,
    cancelable: type !== 'mousemove',
    view: window,
    clientX: point.clientX,
    clientY: point.clientY,
    button: 0,
  }))
}

export function getElCenter(el: Element): ClientPoint {
  const rect = el.getBoundingClientRect()
  return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
}

/*
A whole drag, as the Karma suites' $(el).simulate('drag', { dx, dy }) did it: mousedown on the element's
center, 5 mousemoves on the document 20ms apart, then mouseup and click on the element (or mouseup on the
document if the element is gone). Resolves a timeout after the release, so a drop finishing
asynchronously has finished.
*/
export function simulateDrag(el: Element, dx: number, dy: number): Promise<void> {
  const MOVES = 5
  const DURATION = 100
  const start = getElCenter(el)
  const pointAt = (progress: number): ClientPoint => ({
    clientX: start.clientX + dx * progress,
    clientY: start.clientY + dy * progress,
  })

  return new Promise((resolve) => {
    let moveIndex = 0

    simulateMouse(el, 'mousedown', start)

    const intervalId = setInterval(() => {
      moveIndex += 1

      const point = pointAt(moveIndex / MOVES)
      simulateMouse(document, 'mousemove', point)

      if (moveIndex >= MOVES) {
        clearInterval(intervalId)

        if (document.contains(el)) {
          simulateMouse(el, 'mouseup', point)
          simulateMouse(el, 'click', point)
        } else {
          simulateMouse(document, 'mouseup', point)
        }

        setTimeout(resolve, 0)
      }
    }, DURATION / MOVES)
  })
}
