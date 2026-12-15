import { CalendarApiImpl } from '../api/CalendarApiImpl'
import { ViewImpl } from '../api/ViewImpl'
import { DateEnv } from '../datelib/env'
import { PluginHooks } from '../plugins/plugin-types'
import { createContext, type Context } from 'react'
import { DateProfileGenerator } from '../date-profile/DateProfileGenerator'
import { ViewSpec } from '../views/view-spec'
import { CalendarData } from '../store/data-types'
import { Action } from '../store/actions'
import { Emitter } from '../util/Emitter'
import { HitTargetRegistry } from '../interactions/HitTargetRegistry'
import { CalendarContext } from './CalendarContext'
import { ViewOptionsRefined, CalendarListeners } from '../options/options'
import { CalendarNowManager } from '../now/CalendarNowManager'

export const ViewContextType: Context<any> = createContext<ViewContext>({} as any) // for Components
export type ResizeHandler = () => void

/*
it's important that ViewContext extends CalendarContext so that components that subscribe to ViewContext
can pass in their ViewContext to util functions that accept CalendarContext.
*/
export interface ViewContext extends CalendarContext {
  options: ViewOptionsRefined // more specific than BaseOptionsRefined
  dateProfileGenerator: DateProfileGenerator
  viewSpec: ViewSpec
  viewApi: ViewImpl
  baseId: string
  scopeClass: string
  hitTargets: HitTargetRegistry
}

export function buildViewContext(
  viewSpec: ViewSpec,
  viewApi: ViewImpl,
  viewOptions: ViewOptionsRefined,
  dateProfileGenerator: DateProfileGenerator,
  dateEnv: DateEnv,
  nowManager: CalendarNowManager,
  pluginHooks: PluginHooks,
  dispatch: (action: Action) => void,
  getCurrentData: () => CalendarData,
  emitter: Emitter<Required<CalendarListeners>>,
  calendarApi: CalendarApiImpl,
  baseId: string,
  scopeClass: string,
  hitTargets: HitTargetRegistry,
): ViewContext {
  return {
    dateEnv,
    nowManager,
    options: viewOptions,
    pluginHooks,
    emitter,
    dispatch,
    getCurrentData,
    calendarApi,
    viewSpec,
    viewApi,
    dateProfileGenerator,
    baseId,
    scopeClass,
    hitTargets,
  }
}
