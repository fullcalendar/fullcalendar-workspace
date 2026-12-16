import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect'
import { HitComboRule } from './HitTargetRegistry'
import { useViewContext } from '../context/useViewContext'
import { useStableCallback } from '../hooks/useStableCallback'

/*
Sets the view's rule for which two hits a date selection or event resize may join, across all of
the calendar's hit targets, while the view is mounted. The rule needn't be stable.
*/
export function useHitComboRule(rule: HitComboRule): void {
  const { hitTargets } = useViewContext()
  const stableRule = useStableCallback(rule)

  useIsomorphicLayoutEffect(() => {
    hitTargets.comboRule = stableRule

    return () => {
      if (hitTargets.comboRule === stableRule) {
        hitTargets.comboRule = null
      }
    }
  }, [hitTargets])
}
