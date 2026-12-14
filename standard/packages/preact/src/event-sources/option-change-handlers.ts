import { CalendarData } from '../store/data-types'
import { PluginInput } from '../index'
import { EventSource } from './event-source'
import { parseEventSource } from './event-source-parse'
import { matchEntries } from '../data-sources/reconcile'
import { isSourceInputEqual } from '../data-sources/source'
import { hashValuesToArray, isPlainObject } from '../util/object'

export const changeHandlerPlugin = {
  name: 'change-handler',
  optionChangeHandlers: { // one handler, so the store calls it once when both change
    events: handleEventSourceOptions,
    eventSources: handleEventSourceOptions,
  },
} as PluginInput

/*
Makes the calendar's sources those of `events` and `eventSources`, together. A source given again, as the
same object or with the same `id`, stays if nothing in it changed. An array source that changed, or whose
option was named as changed (it, or an event, may have changed in place), stays too, with its new settings
and events, and the events keep their ids. So does an array source in place of which one new array is given
(`events` changed, say). The rest are removed and added. Sources added with addEventSource() are removed too.

As it always has, one array given for the calendar's only source replaces all events, those added with
addEvent() too, which otherwise stay. Inconsistent: fullcalendar-architecture's
bugs/addevent-events-on-events-change.md
*/
function handleEventSourceOptions(_input: unknown, data: CalendarData, forcedNames: string[]) {
  let events = data.calendarApi.getOption('events')
  let eventSources = data.calendarApi.getOption('eventSources')
  let inputs = (events ? [events] : []).concat(eventSources || [])
  let prevSources: EventSource<any>[] = hashValuesToArray(data.eventSources)
  let matches = matchEntries(prevSources, inputs)
  let newArrayIndexes = Object.keys(inputs).filter((i) => !matches[i] && Array.isArray(inputs[i]))
  let goneArraySources = prevSources.filter((source) => matches.indexOf(source) === -1 && Array.isArray(source.raw))
  let goneSources = new Set(prevSources)
  let newInputs = []

  if (newArrayIndexes.length === 1 && goneArraySources.length === 1) {
    matches[newArrayIndexes[0]] = goneArraySources[0]
  }

  inputs.forEach((input, i) => {
    let match = matches[i]
    let mayBeEdited = forcedNames.indexOf(events && !i ? 'events' : 'eventSources') !== -1

    if (match) {
      let isArraySource = Array.isArray(match.meta)

      if (
        (match.raw === input && !mayBeEdited) ||
        (isSourceInputEqual(match, input) && !(isArraySource && mayBeEdited))
      ) {
        if (match.raw !== input) {
          // refetch from what was given last, which the app may edit. Nothing to render, so no action
          let { meta } = parseEventSource(input, data)
          Object.assign(match, {
            raw: input,
            meta: isPlainObject(meta) ? { ...match.meta, ...meta } : meta, // a plugin may keep what it fetched there
          })
        }

        goneSources.delete(match)
        return
      }

      let eventSource = isArraySource && parseEventSource(input, data)

      if (eventSource && Array.isArray(eventSource.meta)) {
        goneSources.delete(match)
        data.dispatch({
          type: 'RESET_EVENT_SOURCE',
          sourceId: match.sourceId,
          eventSource,
          mayBeEdited,
          replacesAll: inputs.length === 1 && prevSources.length === 1 && Array.isArray(input),
        })
        return
      }
    }

    newInputs.push(input)
  })

  goneSources.forEach((source) => {
    data.dispatch({
      type: 'REMOVE_EVENT_SOURCE',
      sourceId: source.sourceId,
    })
  })

  for (let newInput of newInputs) {
    data.calendarApi.addEventSource(newInput)
  }
}
