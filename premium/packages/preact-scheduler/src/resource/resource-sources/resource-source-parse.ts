import { RefinedOptionsFromRefiners, RawOptionsFromRefiners } from '@fullcalendar/core/protected-api'
import { identity, Identity, refineProps, Dictionary, warn, normalizeSourceInput, buildSource } from '@fullcalendar/preact/protected-api'
import { ResourceInput } from '../resource'
import { ResourceFunc } from './func-resource-source'
import { ResourceSource } from './resource-source'
import { getResourceSourceDefs } from './resource-source-defs'

// TODO: make this a plugin-able parser
// TODO: success/failure
export const RESOURCE_SOURCE_REFINERS = {
  id: String,

  // for array. TODO: move to resource-array
  resources: identity as Identity<ResourceInput[] | ResourceFunc>,

  // for json feed. TODO: move to resource-json-feed
  url: String,
  method: String,
  startParam: String,
  endParam: String,
  timeZoneParam: String,
  extraParams: identity as Identity<Dictionary | (() => Dictionary)>,
}

export type ResourceSourceInputObject = RawOptionsFromRefiners<typeof RESOURCE_SOURCE_REFINERS>
export type ResourceSourceRefined = RefinedOptionsFromRefiners<typeof RESOURCE_SOURCE_REFINERS>

export type ResourceSourceInput =
  ResourceSourceInputObject |
  ResourceInput[] |
  ResourceFunc |
  string // url

export function parseResourceSource(input: ResourceSourceInput): ResourceSource<any> | null {
  let inputObj = normalizeSourceInput(input, 'resources')

  if (inputObj) {
    let { refined, extra } = refineProps(inputObj, RESOURCE_SOURCE_REFINERS)

    warnUnknownProps(extra)

    let source = buildSource(input, refined, getResourceSourceDefs())

    return source && { ...source, entries: [], parseInputs: [] }
  }

  return null
}

function warnUnknownProps(props) {
  for (let propName in props) {
    warn(`Unknown resource-source property \`${propName}\`.`)
  }
}
