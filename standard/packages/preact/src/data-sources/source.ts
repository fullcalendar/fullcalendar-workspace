import { DateRange } from '@full-ui/headless-calendar'
import { guid } from '../util/misc'

/*
What event sources and the resource source share: the input as given, the def that fetches it (its
index among the defs, with the meta it parsed), and the latest fetch. Each fetch gets a new id, and
only the response to the latest is taken, so a slow response to an outdated fetch is ignored
*/
export interface Source<Meta> {
  _raw: any
  sourceId: string
  sourceDefId: number // one of the few IDs that's a NUMBER not a string
  meta: Meta
  publicId: string
  isFetching: boolean
  latestFetchId: string
  fetchRange: DateRange | null // of the latest response. Also marks that one has come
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
        _raw: input,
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

export function startFetch<S extends Source<any>>(source: S, fetchId: string): S {
  return { ...source, isFetching: true, latestFetchId: fetchId }
}

// the same source if the response isn't to the latest fetch
export function receiveFetch<S extends Source<any>>(source: S, fetchId: string, fetchRange: DateRange | null): S {
  if (fetchId === source.latestFetchId) {
    return { ...source, isFetching: false, fetchRange }
  }

  return source
}
