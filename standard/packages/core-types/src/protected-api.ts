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
Dates are numbers, of two kinds. The brands exist only in types, so the two can't be passed for each other.
- PlainMs: a wall-clock reading in the calendar's time zone, as the milliseconds from 1970 to the
  reading, as if it were UTC. `new Date(ms)` has the reading in its UTC fields
- ZonedMs: an exact instant, as epoch milliseconds
*/
declare const plainBrand: unique symbol
declare const zonedBrand: unique symbol
export type PlainMs = number & { readonly [plainBrand]: true }
export type ZonedMs = number & { readonly [zonedBrand]: true }

export type DateInput = Date | string | number | number[]

export interface DateRange<Marker extends PlainMs = PlainMs> {
  start: Marker
  end: Marker
}

// a date of either kind
export type DateValue =
  { kind: 'plain', ms: PlainMs } |
  { kind: 'zoned', ms: ZonedMs }

/*
What a date input says: an exact instant if it names one (a Date, epoch milliseconds, or an ISO string with
an offset), otherwise a reading
*/
export type ParsedDate = DateValue & {
  isTimeUnspecified: boolean
  offset?: number // in minutes, if a string has one. 0 for a Z
}

// converts between the two kinds of date
export interface TimeZone {
  readonly id: string
  toPlain(z: ZonedMs): PlainMs
  toZoned(p: PlainMs): ZonedMs
}

// The parts of the calendar's date environment that plugins use
export interface DateEnv {
  timeZone: string
  weekDow: number // which day begins the week
  createMarker(input: DateInput): PlainMs | null
  createMarkerMeta(input: DateInput): ParsedDate | null
  getTimeZone(id: string | number): TimeZone // an IANA name, or an offset in minutes
  toDate(marker: PlainMs): Date
  formatIso(marker: PlainMs, extraOptions?: any): string
}

/*
One point in time, expressed both ways formatters need it:
- instantMs: the real epoch instant, suitable for Intl formatters constructed with the
  calendar's actual time zone
- marker: the wall-clock reading of that instant in the calendar's zone, for output derived from
  it, like week numbers
*/
export interface ZonedInstant {
  marker: PlainMs
  instantMs: ZonedMs
}

/*
What formatting functions and plugins get for a date. `marker` is a Date whose UTC fields hold the
reading. The fields are Gregorian, the month 0-based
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

declare const calendarSystemBrand: unique symbol

/** An opaque calendar system imported from a connector's calendar-systems entry point. */
export interface CalendarSystem {
  readonly id: string
  readonly [calendarSystemBrand]: true
}
