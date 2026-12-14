import { PlainMs, markerKey } from './marker'
import { padStart } from './utils'

// timeZoneOffset is in minutes
export function buildIsoString(marker: PlainMs, timeZoneOffset?: number, stripZeroTime: boolean = false) {
  let s = markerKey(marker) // the ISO string of the reading, as if UTC

  s = s.replace('.000', '')

  if (stripZeroTime) {
    s = s.replace('T00:00:00Z', '')
  }

  if (s.length > 10) {
    if (timeZoneOffset == null) {
      s = s.replace('Z', '')
    } else if (timeZoneOffset !== 0) {
      s = s.replace('Z', formatTimeZoneOffset(timeZoneOffset, true))
    }
  }

  return s
}

export function formatDayString(marker: PlainMs) {
  return markerKey(marker).replace(/T.*$/, '')
}

export function formatIsoMonthStr(marker: PlainMs) {
  return markerKey(marker).match(/^\d{4}-\d{2}/)[0]
}

export function formatIsoTimeString(marker: PlainMs) {
  return markerKey(marker).replace(/^.*T|\..*$/g, '')
}

export function formatTimeZoneOffset(minutes: number, doIso = false) {
  let abs = Math.round(Math.abs(minutes)) // zones had offsets with seconds once
  let sign = minutes < 0 ? '-' : '+'
  let hours = Math.floor(abs / 60)
  let mins = abs % 60

  if (doIso) {
    return `${sign + padStart(hours, 2)}:${padStart(mins, 2)}`
  }
  return `GMT${sign}${hours}${mins ? `:${padStart(mins, 2)}` : ''}`
}

export function joinDateTimeFormatParts(parts: { value: string }[]): string {
  let s = ''

  for (const part of parts) {
    s += part.value
  }

  return s
}
