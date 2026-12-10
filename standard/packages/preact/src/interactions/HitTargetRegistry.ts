import { EventClicking } from './EventClicking'
import { EventHovering } from './EventHovering'
import { Interaction, InteractionClass } from './interaction'
import { HitTarget, HitTargetStore, hitTargetStore } from './hit-target'
import { Hit } from './hit'

// whether a date selection or event resize may join two hits (ex: resource views keep one resource)
export type HitComboRule = (hit0: Hit, hit1: Hit) => boolean

const DEFAULT_INTERACTIONS: InteractionClass[] = [
  EventClicking,
  EventHovering,
]

/*
A calendar's registered hit targets, each with its interactions: clicking and hovering events, and,
unless the target disables hits, the plugins' (dragging, selecting). Selecting and resizing query the
calendar's targets. The targets also go in the global hitTargetStore, for dragging between calendars
*/
export class HitTargetRegistry {
  targets: HitTargetStore = {}
  comboRule: HitComboRule | null = null // the view's, set with useHitComboRule
  private interactionsByUid: { [uid: string]: Interaction[] } = {}

  constructor(
    private getComponentInteractions: () => InteractionClass[], // the plugins', as of the latest render
  ) {
  }

  register = (target: HitTarget) => {
    this.unregister(target.uid) // in case it registers again without unregistering

    let interactionClasses = DEFAULT_INTERACTIONS
    if (!target.disableHits) {
      interactionClasses = interactionClasses.concat(this.getComponentInteractions())
    }

    this.interactionsByUid[target.uid] = interactionClasses.map((TheInteractionClass) => new TheInteractionClass(target))
    this.targets[target.uid] = hitTargetStore[target.uid] = target
  }

  unregister = (uid: string) => {
    let interactions = this.interactionsByUid[uid]

    if (interactions) {
      for (let interaction of interactions) {
        interaction.destroy()
      }
      delete this.interactionsByUid[uid]
    }

    delete this.targets[uid]
    delete hitTargetStore[uid]
  }

  isComboAllowed(hit0: Hit, hit1: Hit): boolean {
    return !this.comboRule || this.comboRule(hit0, hit1)
  }
}
