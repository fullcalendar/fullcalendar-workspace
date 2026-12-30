import { requestJson } from '../util/requestJson'
import { CalendarContext } from '../context/CalendarContext'
import { EventSourceDef } from './event-source-def'
import { DateRange } from '../datelib/date-range'
import { JSON_FEED_EVENT_SOURCE_REFINERS } from './json-feed-event-source-refiners'
import { EventInput, PluginInput } from '../api/public-types'

interface JsonFeedMeta {
  url: string
  format: 'json' // for EventSourceImpl
  method: string
  extraParams?: any
  startParam?: string
  endParam?: string
  timeZoneParam?: string
}

let eventSourceDef: EventSourceDef<JsonFeedMeta> = {

  parseMeta(refined) {
    if (refined.url && (refined.format === 'json' || !refined.format)) {
      return {
        url: refined.url,
        format: 'json',
        method: (refined.method || 'GET').toUpperCase(),
        extraParams: refined.extraParams,
        startParam: refined.startParam,
        endParam: refined.endParam,
        timeZoneParam: refined.timeZoneParam,
      }
    }
    return null
  },

  fetch(arg, successCallback, errorCallback) {
    const { meta } = arg.eventSource
    const requestParams = buildRequestParams(meta, arg.range, arg.context)

    requestJson(
      meta.method,
      meta.url,
      requestParams,
    ).then(
      ([rawEvents, response]: [EventInput[], Response]) => {
        successCallback({ rawEvents, response })
      },
      errorCallback,
    )
  },

}

export const jsonFeedEventSourcePlugin = {
  name: 'json-event-source',
  eventSourceRefiners: JSON_FEED_EVENT_SOURCE_REFINERS,
  eventSourceDefs: [eventSourceDef],
} as PluginInput

function buildRequestParams(meta: JsonFeedMeta, range: DateRange, context: CalendarContext) {
  const { dateEnv, options } = context
  const startParam = meta.startParam ?? options.startParam
  const endParam = meta.endParam ?? options.endParam
  const timeZoneParam = meta.timeZoneParam ?? options.timeZoneParam
  const params = Object.assign({}, typeof meta.extraParams === 'function' ? meta.extraParams() : meta.extraParams)

  params[startParam] = dateEnv.formatIso(range.start)
  params[endParam] = dateEnv.formatIso(range.end)

  if (dateEnv.timeZone !== 'local') {
    params[timeZoneParam] = dateEnv.timeZone
  }

  return params
}
