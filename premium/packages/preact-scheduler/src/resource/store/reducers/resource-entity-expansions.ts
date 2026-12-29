import { ResourceAction } from '../actions'

export type ResourceEntityExpansions = { [id: string]: boolean }

export function reduceResourceEntityExpansions(
  expansions: ResourceEntityExpansions | null,
  action: ResourceAction | null,
): ResourceEntityExpansions {
  if (!expansions || !action) {
    return Object.create(null)
  }

  switch (action.type) {
    case 'SET_RESOURCE_ENTITY_EXPANDED':
      return Object.assign(Object.create(null), expansions, { [action.id]: action.isExpanded })

    default:
      return expansions
  }
}
