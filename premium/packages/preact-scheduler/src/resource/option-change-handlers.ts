import { CalendarContext } from '@fullcalendar/preact/protected-api'

export const optionChangeHandlers = {
  resources: handleResources,
}

/*
Without a source before, the resource reducer has already made one from the options (it does so
whenever there's none)
*/
function handleResources(newSourceInput, context: CalendarContext) {
  let { resourceSource } = context.getCurrentData()

  if (resourceSource && resourceSource._raw !== newSourceInput) {
    context.dispatch({
      type: 'RESET_RESOURCE_SOURCE',
      resourceSourceInput: newSourceInput,
    })
  }
}
