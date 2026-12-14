import { CalendarContext } from '@fullcalendar/preact/protected-api'

export const optionChangeHandlers = {
  resources: handleResources,
}

/*
Replaces the source when given a new input, or the same one named as changed (it may have changed in
place). Without a source before (no resources given, removed, or not parsed), there's no input to keep
*/
function handleResources(newSourceInput, context: CalendarContext, forcedNames: string[]) {
  let { resourceSource } = context.getCurrentData()
  let mayBeEdited = forcedNames.indexOf('resources') !== -1

  if (
    mayBeEdited ||
    (resourceSource ? resourceSource.raw : undefined) !== newSourceInput
  ) {
    context.dispatch({
      type: 'RESET_RESOURCE_SOURCE',
      resourceSourceInput: newSourceInput,
      mayBeEdited,
    })
  }
}
