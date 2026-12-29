import { CalendarContext, removeExact } from '@fullcalendar/preact/protected-api'

/*
One pair of window beforeprint/afterprint listeners, shared by every mounted calendar, relayed to
each calendar as its _beforeprint/_afterprint events
*/

const emitters: CalendarContext['emitter'][] = []

export function contextInit({ emitter }: CalendarContext): void {
  if (!emitters.length) {
    attachGlobalHandlers()
  }
  emitters.push(emitter)

  emitter.on('_unmount', function handleUnmount() {
    emitter.off('_unmount', handleUnmount)
    removeExact(emitters, emitter)
    if (!emitters.length) {
      removeGlobalHandlers()
    }
  })
}

function attachGlobalHandlers() {
  window.addEventListener('beforeprint', handleBeforePrint)
  window.addEventListener('afterprint', handleAfterPrint)

  /*
  // for testing
  let forPrint = false
  document.addEventListener('keypress', (ev) => {
    if (ev.key === 'p') {
      forPrint = !forPrint
      if (forPrint) {
        handleBeforePrint()
      } else {
        handleAfterPrint()
      }
    }
  })
  */
}

function removeGlobalHandlers() {
  window.removeEventListener('beforeprint', handleBeforePrint)
  window.removeEventListener('afterprint', handleAfterPrint)
}

function handleBeforePrint() {
  for (const emitter of emitters) {
    emitter.trigger('_beforeprint')
  }
}

function handleAfterPrint() {
  for (const emitter of emitters) {
    emitter.trigger('_afterprint')
  }
}
