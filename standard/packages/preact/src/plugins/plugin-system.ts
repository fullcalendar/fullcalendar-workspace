import { PluginInput, PluginHooks } from './plugin-types'
import { mergeViewOptionsMap } from '../options/merge'

type HookCombiner = (value0: any, value1: any) => any

const concat: HookCombiner = (list0, value1) => (value1 ? list0.concat(value1) : list0) // one, or a list
const assign: HookCombiner = (map0, map1) => ({ ...map0, ...map1 })
const takeFirst: HookCombiner = (value0, value1) => value0 || value1 || value0 // the earlier plugin's
const takeLast: HookCombiner = (value0, value1) => value1 || value0
const mergeViews: HookCombiner = (views0, views1) => (views1 ? mergeViewOptionsMap(views0, views1) : views0)

/*
Every extension point, with how a plugin's value is added to those of the plugins before it. The one
place a hook is declared: leaving one out doesn't compile
*/
const HOOK_COMBINERS: { [Name in keyof PluginHooks]-?: HookCombiner } = {
  premiumReleaseDate: (date0, input1) => {
    let date1 = input1 ? new Date(input1) : undefined
    return date0 && date1 ? new Date(Math.max(date0.valueOf(), date1.valueOf())) : (date0 || date1)
  },
  reducers: concat,
  isLoadingFuncs: concat,
  contextInit: concat,
  eventRefiners: assign,
  eventDefMemberAdders: concat,
  eventSourceRefiners: assign,
  isDraggableTransformers: concat,
  eventDragMutationMassagers: concat,
  eventDefMutationAppliers: concat,
  dateSelectionTransformers: concat,
  datePointTransforms: concat,
  dateSpanTransforms: concat,
  views: mergeViews,
  viewPropsTransformers: concat,
  validationScoper: takeLast,
  externalDefTransforms: concat,
  viewContainerAppends: concat,
  eventDropTransformers: concat,
  calendarInteractions: concat,
  componentInteractions: concat,
  eventSourceDefs: concat,
  cmdFormatter: takeLast,
  recurringTypes: concat,
  initialView: takeFirst,
  elementDraggingImpl: (value0, value1) => value0 || value1, // no plugin supplying one gives undefined
  optionChangeHandlers: assign,
  printRenderer: takeFirst,
  horizontalGrid: takeFirst,
  scrollerSyncerClass: takeFirst,
  listenerRefiners: assign,
  optionRefiners: assign,
  dataOptionRefiners: assign,
  optionDefaults: concat,
  propSetHandlers: assign,
}

// what a single-value hook is when no plugin gives one. A list starts empty, and so does a map
const HOOK_DEFAULTS: Partial<PluginHooks> = {
  premiumReleaseDate: undefined,
  elementDraggingImpl: null,
  initialView: '',
  validationScoper: null,
  cmdFormatter: null,
  printRenderer: null,
  horizontalGrid: null,
  scrollerSyncerClass: null,
}

export function buildPluginHooks(pluginDefs: PluginInput[], globalDefs: PluginInput[]): PluginHooks {
  let pluginNames: { [pluginName: string]: true } = {}
  let hooks = { ...HOOK_DEFAULTS } as PluginHooks

  for (let hookName in HOOK_COMBINERS) {
    let combine = HOOK_COMBINERS[hookName]

    if (combine === concat) {
      hooks[hookName] = []
    } else if (combine === assign || combine === mergeViews) {
      hooks[hookName] = {}
    }
  }

  function addDefs(defs: PluginInput[]) {
    for (let def of defs) {
      let { name } = def

      if (!name) {
        throw new Error('Plugin must specify a name')
      }
      if (def.majorVersionError) { // a plugin from an older major version, which can't work here
        throw new Error(def.majorVersionError)
      }

      if (!pluginNames[name]) {
        pluginNames[name] = true

        for (let hookName in HOOK_COMBINERS) {
          hooks[hookName] = HOOK_COMBINERS[hookName](hooks[hookName], def[hookName])
        }

        addDefs(def.deps || [])
      }
    }
  }

  addDefs(pluginDefs || [])
  addDefs(globalDefs)

  return hooks
}
