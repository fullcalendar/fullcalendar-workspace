export interface BaseOptions {
}

export interface BaseOptionsRefined {
}

export interface EventSourceOptions {
}

export interface EventSourceOptionsRefined {
}

export interface EventRefiners {
}

export type RawOptionsFromRefiners<Refiners extends GenericRefiners> = {
  [Prop in keyof Refiners]?: // all optional
    Refiners[Prop] extends ((input: infer RawType, optionName: string) => infer RefinedType)
      ? (any extends RawType ? RefinedType : RawType) // if input type `any`, use output (for Boolean/Number/String)
      : never
}

export type RefinedOptionsFromRefiners<Refiners extends GenericRefiners> = {
  [Prop in keyof Refiners]?: // all optional
    Refiners[Prop] extends ((input: any, optionName: string) => infer RefinedType)
      ? RefinedType
      : never
}

type GenericRefiners = {
  [propName: string]: (input: any, propName: string) => any
}

export type Identity<T = any> = (raw: T) => T

export class JsonRequestError extends Error {
  response: Response

  constructor(message: string, response: Response) {
    super(message)
    this.response = response
  }
}

export function requestJson<ParsedResponse>(
  method: string,
  url: string,
  params: Record<string, any>
): Promise<[ParsedResponse, Response]> {
  method = method.toUpperCase()
  const fetchOptions: RequestInit = {
    method,
  }
  if (method === 'GET') {
    url += (url.indexOf('?') === -1 ? '?' : '&') +
      new URLSearchParams(params)
  }
  else {
    fetchOptions.body = new URLSearchParams(params)
    fetchOptions.headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
    }
  }
  return fetch(url, fetchOptions).then((fetchRes) => {
    if (fetchRes.ok) {
      return fetchRes.json().then((parsedResponse) => {
        return [parsedResponse, fetchRes]
      }, () => {
        throw new JsonRequestError('Failure parsing JSON', fetchRes)
      })
    }
    else {
      throw new JsonRequestError('Request failed', fetchRes)
    }
  })
}

export function identity<T>(raw: T): T {
  return raw
}

// Dates
// -------------------------------------------------------------------------------------------------
// The date types plugins see. @fullcalendar/preact implements them; this package holds no date code.

/*
The wall-clock reading in the calendar's time zone: a Temporal PlainDateTime record (from
temporal-polyfill's function API, in the ISO calendar). Declared by its fields, not by
temporal-polyfill's type, whose declarations don't check without skipLibCheck
*/
export interface DateMarker {
  readonly year: number
  readonly month: number // 1-based
  readonly monthCode: string
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly millisecond: number
}

export type DateInput = Date | string | number | number[]

export interface DateRange<Marker extends DateMarker = DateMarker> {
  start: Marker
  end: Marker
}

export interface DateMarkerMeta {
  marker: DateMarker
  isTimeUnspecified: boolean
  // the exact epoch instant, present only when the input unambiguously expressed one
  // (ISO string with offset, Date object, epoch ms). Civil strings/arrays leave it undefined.
  // when present, always agrees with marker: timestampToMarker(instantMs) === marker
  instantMs?: number
}

// The parts of the calendar's date environment that plugins use
export interface DateEnv {
  timeZone: string
  weekDow: number // which day begins the week
  createMarker(input: DateInput): DateMarker | null
  createMarkerMeta(input: DateInput): DateMarkerMeta | null
  toDate(marker: DateMarker): Date
  formatIso(marker: DateMarker, extraOptions?: any): string
}

/*
One point in time, expressed both ways formatters need it:
- instantMs: the real epoch instant, suitable for Intl formatters constructed with the
  calendar's actual time zone
- marker: the wall-clock reading of that instant in the calendar's zone (UTC-field
  encoding), for wall-clock-derived output like week numbers and calendar-system arrays
*/
export interface ZonedInstant {
  marker: DateMarker
  instantMs: number
}

/*
What formatting functions and plugins get for a date. `marker` is a Date whose UTC fields hold the
reading, as markers were before they were records; the fields are Gregorian, the month 0-based
*/
export interface ExpandedZonedInstant {
  marker: Date
  instantMs: number
  timeZoneOffset: number
  array: number[]
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  millisecond: number
}

// What a formatting plugin's cmdFormatter receives
export interface VerboseFormattingData {
  date: ExpandedZonedInstant
  start: ExpandedZonedInstant
  end?: ExpandedZonedInstant | null
  timeZone: string
  localeCodes: string[]
}
