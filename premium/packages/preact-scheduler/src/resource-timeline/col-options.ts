import type { ReactNode } from 'react'
import { ClassNameGenerator } from '@fullcalendar/preact/public-api'
import {
  ContentGenerator, DidMountHandler, WillUnmountHandler,
  joinFuncishClassNames, mergeContentInjectors, mergeLifecycleCallbacks, ViewOptionsRefined, warn,
} from '@fullcalendar/preact/protected-api'
import type { CssDimValue } from '@fullcalendar/preact/public-api'
import { DimConfig, ensureDimConfigsGrow, parseDimConfig, toSiblingDimConfig } from './col-positioning'
import { DEFAULT_RESOURCE_ORDER } from '../resource/resource-hierarchy'
import { Resource, getPublicId } from '../resource/resource'
import { ResourceColumnHeaderInfo, ResourceCellInfo } from './info-types'

/*
The spreadsheet's column specs (the resourceColumns option) and the resource-group specs, and
processColOptions, which builds both from a view's options and splits resourceOrder between them
*/

export interface ColHeaderRenderHooks {
  headerClass?: ClassNameGenerator<ResourceColumnHeaderInfo>
  headerInnerClass?: ClassNameGenerator<ResourceColumnHeaderInfo>
  headerResizerClass?: ClassNameGenerator<ResourceColumnHeaderInfo>
  headerContent?: ContentGenerator<ResourceColumnHeaderInfo>
  headerDefault?: (renderProps: ResourceColumnHeaderInfo) => ReactNode
  headerDidMount?: DidMountHandler<ResourceColumnHeaderInfo>
  headerWillUnmount?: WillUnmountHandler<ResourceColumnHeaderInfo>
}

export interface ColSpec extends ColHeaderRenderHooks {
  group?: boolean
  isMain?: boolean // whether its the first resource-specific unique cell for the row
  width?: number | string // string for percentage like '50%'
  field?: string

  cellClass?: ClassNameGenerator<ResourceCellInfo>
  cellInnerClass?: ClassNameGenerator<ResourceCellInfo>
  cellContent?: ContentGenerator<ResourceCellInfo>
  cellDidMount?: DidMountHandler<ResourceCellInfo>
  cellWillUnmount?: WillUnmountHandler<ResourceCellInfo>
}

export interface GroupLaneRenderHooks {
  laneClass?: ClassNameGenerator<ResourceCellInfo>
  laneInnerClass?: ClassNameGenerator<ResourceCellInfo>
  laneContent?: ContentGenerator<ResourceCellInfo>
  laneDidMount?: DidMountHandler<ResourceCellInfo>
  laneWillUnmount?: WillUnmountHandler<ResourceCellInfo>
}

export interface GroupSpec extends GroupLaneRenderHooks {
  field?: string
  order?: number

  labelClass?: ClassNameGenerator<ResourceCellInfo>
  labelInnerClass?: ClassNameGenerator<ResourceCellInfo>
  labelContent?: ContentGenerator<ResourceCellInfo>
  labelDidMount?: DidMountHandler<ResourceCellInfo>
  labelWillUnmount?: WillUnmountHandler<ResourceCellInfo>
}

const SPREADSHEET_COL_MIN_WIDTH = 50

export interface ProcessedColSpec extends ColSpec {
  index: number // position in resourceColumns before group columns move to the front
  isMain: boolean
}

export function processColOptions(options: ViewOptionsRefined) {
  let allColSpecs: ColSpec[] = options.resourceColumns || []
  let superHeaderRendering = null

  if (!allColSpecs.length) {
    allColSpecs.push({
      headerDefault: () => 'Resources', // TODO: view.defaults
    })
  } else if (options.resourceColumnHeaderContent) { // weird way to determine if content
    superHeaderRendering = {
      headerClass: options.resourceColumnHeaderClass,
      headerInnerClass: options.resourceColumnHeaderInnerClass,
      headerContent: options.resourceColumnHeaderContent,
      headerDidMount: options.resourceColumnHeaderDidMount,
      headerWillUnmount: options.resourceColumnHeaderWillUnmount,
    }
  }

  let resourceColSpecs: ProcessedColSpec[] = []
  let groupColSpecs: ProcessedColSpec[] = [] // part of the colSpecs, but filtered out in order to put first
  let groupSpecs: GroupSpec[] = []
  let foundMainColSpec = false

  for (let index = 0; index < allColSpecs.length; index++) {
    let colSpec = allColSpecs[index]
    let destColSpecs = colSpec.group ? groupColSpecs : resourceColSpecs

    destColSpecs.push({
      ...colSpec,
      index,
      isMain: (
        (!colSpec.group && !foundMainColSpec)
          ? (foundMainColSpec = true)
          : false
      ),

      headerClass: joinFuncishClassNames(options.resourceColumnHeaderClass, colSpec.headerClass, 'resourceColumnHeaderClass'),
      headerInnerClass: joinFuncishClassNames(options.resourceColumnHeaderInnerClass, colSpec.headerInnerClass, 'resourceColumnHeaderInnerClass'),
      headerResizerClass: joinFuncishClassNames(options.resourceColumnResizerClass, colSpec.headerResizerClass, 'resourceColumnResizerClass'),
      headerContent: mergeContentInjectors(options.resourceColumnHeaderContent, colSpec.headerContent),
      headerDidMount: mergeLifecycleCallbacks(options.resourceColumnHeaderDidMount, colSpec.headerDidMount),
      headerWillUnmount: mergeLifecycleCallbacks(options.resourceColumnHeaderWillUnmount, colSpec.headerWillUnmount),

      cellClass: joinFuncishClassNames(options.resourceCellClass, colSpec.cellClass, 'resourceCellClass'),
      cellInnerClass: joinFuncishClassNames(options.resourceCellInnerClass, colSpec.cellInnerClass, 'resourceCellInnerClass'),
      cellContent: mergeContentInjectors(options.resourceCellContent, colSpec.cellContent),
      cellDidMount: mergeLifecycleCallbacks(options.resourceCellDidMount, colSpec.cellDidMount),
      cellWillUnmount: mergeLifecycleCallbacks(options.resourceCellWillUnmount, colSpec.cellWillUnmount),
    })
  }

  if (groupColSpecs.length) {
    groupSpecs = groupColSpecs
  } else {
    let hGroupField = options.resourceGroupField
    if (hGroupField) {
      groupSpecs.push({
        field: hGroupField,

        labelClass: options.resourceGroupHeaderClass,
        labelInnerClass: options.resourceGroupHeaderInnerClass,
        labelContent: options.resourceGroupHeaderContent,
        labelDidMount: options.resourceGroupHeaderDidMount,
        labelWillUnmount: options.resourceGroupHeaderWillUnmount,

        laneClass: options.resourceGroupLaneClass,
        laneInnerClass: options.resourceGroupLaneInnerClass,
        laneContent: options.resourceGroupLaneContent,
        laneDidMount: options.resourceGroupLaneDidMount,
        laneWillUnmount: options.resourceGroupLaneWillUnmount,
      })
    }
  }

  let allOrderSpecs = options.resourceOrder || DEFAULT_RESOURCE_ORDER
  let plainOrderSpecs = []

  for (let orderSpec of allOrderSpecs) {
    let isGroup = false
    for (let groupSpec of groupSpecs) {
      if (groupSpec.field === orderSpec.field) {
        groupSpec.order = orderSpec.order // -1, 0, 1
        isGroup = true
        break
      }
    }
    if (!isGroup) {
      plainOrderSpecs.push(orderSpec)
    }
  }

  const colSpecs = groupColSpecs.concat(resourceColSpecs)

  const colWidthConfigs = colSpecs.map((colSpec) => (
    toSiblingDimConfig(
      parseDimOption(
        colSpec.width,
        SPREADSHEET_COL_MIN_WIDTH,
        'resource column `width`',
        'The column grows to fill the space instead.',
      ),
      /* grow = */ undefined,
      SPREADSHEET_COL_MIN_WIDTH,
    )
  ))

  ensureDimConfigsGrow(colWidthConfigs)

  return {
    groupSpecs,
    orderSpecs: plainOrderSpecs,
    colSpecs,
    groupColCnt: groupColSpecs.length,
    colWidthConfigs,
    superHeaderRendering,
  }
}

/*
Only a number, px or % parses. Anything else warns, naming the option and what happens instead
*/
export function parseDimOption(
  input: CssDimValue | undefined,
  minDim: number,
  name: string,
  fallback: string,
): DimConfig | undefined {
  const dimConfig = parseDimConfig(input, minDim)

  if (input != null && !dimConfig) {
    warn(`Invalid ${name}: ${JSON.stringify(input)}. Expected a number, or a string in px or %. ${fallback}`)
  }
  return dimConfig
}

// what a resource's cell shows in a column: its field, or for a column without one, its title or id
export function getResourceFieldValue(colSpec: ColSpec, resource: Resource, resourceFields: any): any {
  return colSpec.field
    ? resourceFields[colSpec.field]
    : (resource.title || getPublicId(resource.id))
}
