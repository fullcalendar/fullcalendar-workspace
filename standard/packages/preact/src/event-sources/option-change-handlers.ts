import { CalendarData } from '../store/data-types'
import { PluginInput } from '../index'
import { EventSource } from './event-source'
import { hashValuesToArray } from '../util/object'

export const changeHandlerPlugin = {
  name: 'change-handler',
  optionChangeHandlers: { // one handler, so the store calls it once when both change
    events: handleEventSourceOptions,
    eventSources: handleEventSourceOptions,
  },
} as PluginInput

/*
Makes the calendar's sources those of `events` and `eventSources`, together. A source whose input is
still given stays. One array given in place of another (`events` changed, say) reparses the events of
that source, which keeps its id and the ids of events with the same public id; the lone array is
reparsed even when it's the same one, as for an array changed in place and named as changed. The
rest are removed and added. Sources added with addEventSource() are removed too
*/
function handleEventSourceOptions(_input: unknown, data: CalendarData) {
  let { events, eventSources } = data.calendarOptions
  let inputs = (events ? [events] : []).concat(eventSources || [])
  let unfoundSources: EventSource<any>[] = hashValuesToArray(data.getCurrentData().eventSources)
  let isLoneArray = inputs.length === 1 && unfoundSources.length === 1 && isArraySource(unfoundSources[0])
  let newInputs = []

  for (let input of inputs) {
    let foundIndex = isLoneArray ? -1 : unfoundSources.findIndex((source) => source._raw === input)

    if (foundIndex === -1) {
      newInputs.push(input)
    } else {
      unfoundSources.splice(foundIndex, 1)
    }
  }

  if (
    newInputs.length === 1 && Array.isArray(newInputs[0]) &&
    unfoundSources.length === 1 && isArraySource(unfoundSources[0])
  ) {
    data.dispatch({
      type: 'RESET_RAW_EVENTS',
      sourceId: unfoundSources[0].sourceId,
      rawEvents: newInputs[0],
    })
    return
  }

  for (let unfoundSource of unfoundSources) {
    data.dispatch({
      type: 'REMOVE_EVENT_SOURCE',
      sourceId: unfoundSource.sourceId,
    })
  }

  for (let newInput of newInputs) {
    data.calendarApi.addEventSource(newInput)
  }
}

function isArraySource(source: EventSource<any>): boolean {
  return Array.isArray(source._raw)
}
