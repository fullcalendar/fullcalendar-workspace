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
still given stays, and an array source's events are compared again if its option was named as changed
(it, or an event, may have changed in place). One new array given in place of one array source
(`events` changed, say) becomes that source's events, and it keeps its id and those of its events. The
rest are removed and added. Sources added with addEventSource() are removed too.

As it always has, one array given for the calendar's only source replaces all events, those added with
addEvent() too, which otherwise stay. Inconsistent: fullcalendar-architecture's
bugs/addevent-events-on-events-change.md
*/
function handleEventSourceOptions(_input: unknown, data: CalendarData, forcedNames: string[]) {
  let events = data.calendarApi.getOption('events')
  let eventSources = data.calendarApi.getOption('eventSources')
  let inputs = (events ? [events] : []).concat(eventSources || [])
  let forcedInputs = (forcedNames.indexOf('events') !== -1 && events ? [events] : [])
    .concat(forcedNames.indexOf('eventSources') !== -1 && eventSources || [])
  let unfoundSources: EventSource<any>[] = hashValuesToArray(data.getCurrentData().eventSources)
  let replacesAll = inputs.length === 1 && unfoundSources.length === 1
  let newInputs = []

  for (let input of inputs) {
    let foundIndex = unfoundSources.findIndex((source) => source._raw === input)

    if (foundIndex === -1) {
      newInputs.push(input)
    } else {
      let [foundSource] = unfoundSources.splice(foundIndex, 1)
      let rawEvents = Array.isArray(input) ? input : (input as any).events // in its object form

      if (forcedInputs.indexOf(input) !== -1 && Array.isArray(rawEvents)) {
        resetArraySource(foundSource, input, rawEvents)
      }
    }
  }

  let newArrays = newInputs.filter((input) => Array.isArray(input))
  let unfoundArraySources = unfoundSources.filter((source) => Array.isArray(source._raw))

  if (newArrays.length === 1 && unfoundArraySources.length === 1) {
    resetArraySource(unfoundArraySources[0], newArrays[0], newArrays[0])
    newInputs.splice(newInputs.indexOf(newArrays[0]), 1)
    unfoundSources.splice(unfoundSources.indexOf(unfoundArraySources[0]), 1)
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

  function resetArraySource(source: EventSource<any>, rawSource: any, rawEvents: any[]) {
    data.dispatch({
      type: 'RESET_RAW_EVENTS',
      sourceId: source.sourceId,
      rawSource,
      rawEvents,
      mayBeEdited: forcedInputs.indexOf(rawSource) !== -1,
      replacesAll,
    })
  }
}
