import { DateRange } from '../datelib/date-range'
import { guid } from '../util/misc'
import { copyInput, isInputEqual } from '../util/object'

/*
What event sources and the resource source share: the input as given, the def that fetches it (its
index among the defs, with the meta it parsed), and the latest fetch. Each fetch gets a new id, and
only the response to the latest is taken, so a slow response to an outdated fetch is ignored
*/
export interface Source<Meta> {
  raw: any
  inputCopy: any // since the app may edit its object. for isSourceInputEqual
  sourceId: string
  sourceDefId: number // one of the few IDs that's a NUMBER not a string
  meta: Meta
  publicId: string
  isFetching: boolean
  latestFetchId: string
  fetchRange: DateRange | null // last requested dates, cleared on failure
}

// how deep to compare inputs: a source's fields, and those of a plain object in one (`extraParams`)
const SOURCE_DEPTH = 2

// whether the source would be the same. An array is equal if its items are the same objects
export function isSourceInputEqual(source: Source<any>, input: unknown): boolean {
  return isInputEqual(source.inputCopy, input, SOURCE_DEPTH)
}

export interface SourceDefMeta<Refined> {
  parseMeta: (refined: Refined) => unknown
}

/*
A source input in its object form: a string is a URL, and an array or function is the source's items
(`events`, `resources`). Undefined for anything else
*/
export function normalizeSourceInput(input: unknown, itemsName: string): { [name: string]: any } | undefined {
  if (typeof input === 'string') {
    return { url: input }
  }

  if (typeof input === 'function' || Array.isArray(input)) {
    return { [itemsName]: input }
  }

  if (typeof input === 'object' && input) { // not null
    return input
  }

  return undefined
}

// the first def, of the later-added ones first, that takes the refined input. Null if none does
export function buildSource<Refined extends { id?: string }>(
  input: unknown,
  refined: Refined,
  defs: SourceDefMeta<Refined>[],
): Source<any> | null {
  for (let i = defs.length - 1; i >= 0; i -= 1) {
    let meta = defs[i].parseMeta(refined)

    if (meta) {
      return {
        raw: input,
        inputCopy: copyInput(input, SOURCE_DEPTH),
        sourceId: guid(),
        sourceDefId: i,
        meta,
        publicId: refined.id || '',
        isFetching: false,
        latestFetchId: '',
        fetchRange: null,
      }
    }
  }

  return null
}

export function startFetch<S extends Source<any>>(source: S, fetchId: string, fetchRange: DateRange | null): S {
  return { ...source, isFetching: true, latestFetchId: fetchId, fetchRange }
}

// for a response to the latest fetch
export function receiveFetch<S extends Source<any>>(source: S, hasFailed: boolean): S {
  return { ...source, isFetching: false, fetchRange: hasFailed ? null : source.fetchRange }
}

// Invalidate the request in the same reduction that removes the dates, before any queued reply.
export function clearFetch<S extends Source<any>>(source: S): S {
  return source.isFetching || source.latestFetchId || source.fetchRange
    ? { ...source, isFetching: false, latestFetchId: '', fetchRange: null }
    : source
}
