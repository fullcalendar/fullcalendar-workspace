import { DateEnv } from '@full-ui/headless-calendar'
import { useContext } from 'react'
import { DateEnvContext, ViewOptionsContext } from './granular-contexts'
import { ViewOptionsRefined } from '../options/options'

/*
Narrow reads of the view context (see granular-contexts.ts). A consumer re-renders only when the
part it reads changes. useViewContext() is the facade over all of them
*/

export function useDateEnv(): DateEnv {
  return useContext(DateEnvContext)
}

export function useViewOptions(): ViewOptionsRefined {
  return useContext(ViewOptionsContext)
}
