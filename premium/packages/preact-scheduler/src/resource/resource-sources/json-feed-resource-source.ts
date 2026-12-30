import { DateRange, CalendarContext, requestJson, Dictionary } from '@fullcalendar/preact/protected-api'
import { ResourceInput } from '../public-api'
import { ResourceSourceDef } from './resource-source-def'
import { ResourceSourceRefined } from './resource-source-parse'

interface JsonFeedMeta {
  url: string
  method: string
  startParam?: string
  endParam?: string
  timeZoneParam?: string
  extraParams?: Dictionary | (() => Dictionary)
}

export const jsonFeedResourceSource: ResourceSourceDef<JsonFeedMeta> = {

  parseMeta(refined: ResourceSourceRefined) {
    if (refined.url) {
      return {
        url: refined.url,
        method: (refined.method || 'GET').toUpperCase(),
        extraParams: refined.extraParams,
      }
    }
    return null
  },

  fetch(arg, successCallback, errorCallback) {
    const meta = arg.resourceSource.meta
    const requestParams = buildRequestParams(meta, arg.range, arg.context)

    requestJson(
      meta.method,
      meta.url,
      requestParams,
    ).then(
      ([rawResources, response]: [ResourceInput[], Response]) => {
        successCallback({ rawResources, response })
      },
      errorCallback,
    )
  },

}

function buildRequestParams(meta: JsonFeedMeta, range: DateRange | null, context: CalendarContext) {
  const { dateEnv, options } = context
  const params: Dictionary = {}

  if (range) {
    params[meta.startParam ?? options.startParam] = dateEnv.formatIso(range.start)
    params[meta.endParam ?? options.endParam] = dateEnv.formatIso(range.end)

    if (dateEnv.timeZone !== 'local') {
      params[meta.timeZoneParam ?? options.timeZoneParam] = dateEnv.timeZone
    }
  }

  // Unlike event feeds, resource feeds let extra parameters override the date range.
  return Object.assign(params, typeof meta.extraParams === 'function' ? meta.extraParams() : meta.extraParams)
}
