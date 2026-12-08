import { DateEnv } from '@full-ui/headless-calendar'
import { createContext, type Context } from 'react'
import { ViewOptionsRefined } from '../options/options'

/*
Narrow parts of the view context (planning/phase-11-contexts-and-store-reads.md, 11a), for consumers
that need only these. CalendarInner provides them alongside ViewContextType (the facade). The calendar
core, plugin hooks and view spec once had their own too; nothing read them, so they went
*/

export const DateEnvContext: Context<DateEnv> = createContext<DateEnv>({} as any)
export const ViewOptionsContext: Context<ViewOptionsRefined> = createContext<ViewOptionsRefined>({} as any)
