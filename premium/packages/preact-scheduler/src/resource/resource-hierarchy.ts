import { compareByFieldSpecs, flexibleCompare, OrderSpec, parseFieldSpecs } from '@fullcalendar/preact/protected-api'
import { Resource, ResourceHash } from './resource'
import { ResourceApi } from './api/ResourceApi'

interface GenericGroupSpec { // best place for this?
  field?: string
  order?: number
}

export interface Group { // TODO: move somewhere more general?
  id?: string
  spec: GenericGroupSpec
  value: any
}

type GroupIdPath = [field: string | undefined, value: any][]

// Hierarchy
// -------------------------------------------------------------------------------------------------

export interface GenericNode {
  entity: Resource | Group
  children: GenericNode[]
}

export interface GroupNode extends GenericNode {
  entity: Group
  pooledHeight: boolean // does the 'own' node share height with the children?
  children: (GroupNode | ResourceNode)[]
}

export interface ResourceNode extends GenericNode {
  entity: Resource
  resourceFields: any
  children: ResourceNode[]
}

export type ResourceNodeHash = {
  [resourceId: string]: ResourceNode
}

/*
Resources under their parents, and top-level resources under their groups, one level of groups per
group spec. Linked in store order, because a group's place, value and id come from its first member.
Each list of sibling resources is then sorted once. Lists of groups aren't: ensureGroupNode places them

TODO: move away from pooledHeight. simply create child-parent relationships w/ groups+resource
The groups that are row-groups VS col-groups can be determined by colGroupDepth
*/
export function buildResourceHierarchy(
  resourceStore: ResourceHash,
  orderSpecs: OrderSpec<ResourceApi>[],
  groupSpecs: GenericGroupSpec[] = [],
  groupRowDepth: number = 0,
): GenericNode[] {
  const nodeHash: ResourceNodeHash = {}
  const topNodes: GenericNode[] = []

  for (const resourceId in resourceStore) {
    const resource = resourceStore[resourceId]

    nodeHash[resourceId] = {
      entity: resource,
      resourceFields: buildResourceFields(resource),
      children: [],
    }
  }

  for (const resourceId in nodeHash) {
    const resourceNode = nodeHash[resourceId]
    const { parentId } = resourceNode.entity

    if (parentId) {
      // a resource whose parent doesn't exist isn't shown
      nodeHash[parentId]?.children.push(resourceNode)
    } else {
      let siblings = topNodes
      let groupIdPath: GroupIdPath = []

      groupSpecs.forEach((groupSpec, level) => {
        groupIdPath = buildGroupIdPath(groupIdPath, groupSpec.field, resourceNode.resourceFields[groupSpec.field])
        siblings = ensureGroupNode(resourceNode, groupSpec, groupRowDepth <= level, siblings, groupIdPath).children
      })

      siblings.push(resourceNode)
    }
  }

  sortResourceNodes(topNodes, orderSpecs)
  return topNodes
}

/*
Array.sort is stable, so resources that tie keep their store order
*/
function sortResourceNodes(nodes: GenericNode[], orderSpecs: OrderSpec<ResourceApi>[]): void {
  if (nodes.length && (nodes[0] as ResourceNode).resourceFields) {
    (nodes as ResourceNode[]).sort((node0, node1) => compareByFieldSpecs( // TODO: pass in ResourceApi?
      node0.resourceFields,
      node1.resourceFields,
      orderSpecs,
    ))
  }

  for (const node of nodes) {
    sortResourceNodes(node.children, orderSpecs)
  }
}

function ensureGroupNode(
  resourceNode: ResourceNode,
  groupSpec: GenericGroupSpec,
  pooledHeight: boolean,
  resNodes: GenericNode[],
  groupIdPath: GroupIdPath,
): GenericNode {
  let groupValue = resourceNode.resourceFields[groupSpec.field]
  let groupNode: GroupNode | undefined
  let newGroupIndex: number

  // find an existing group that matches, or determine the position for a new group
  if (groupSpec.order) {
    for (newGroupIndex = 0; newGroupIndex < resNodes.length; newGroupIndex += 1) {
      let node = resNodes[newGroupIndex] as GroupNode
      let group = node.entity
      let cmp = flexibleCompare(groupValue, group.value) * groupSpec.order

      if (cmp === 0) {
        groupNode = node
        break
      } else if (cmp < 0) {
        break
      }
    }
  } else { // the groups are unordered
    for (newGroupIndex = 0; newGroupIndex < resNodes.length; newGroupIndex += 1) {
      let node = resNodes[newGroupIndex] as GroupNode
      let group = node.entity

      if (group && groupValue === group.value) {
        groupNode = node
        break
      }
    }
  }

  if (!groupNode) {
    groupNode = {
      entity: {
        id: buildGroupId(groupIdPath),
        value: groupValue,
        spec: groupSpec,
      },
      pooledHeight,
      children: [],
    }

    resNodes.splice(newGroupIndex, 0, groupNode)
  }

  return groupNode
}

function buildResourceFields(resource: Resource): any {
  let obj = { ...resource.extendedProps, ...resource.ui, ...resource }

  delete obj.ui
  delete obj.extendedProps

  return obj
}

// Hierarchy + Flattening
// -------------------------------------------------------------------------------------------------

// how views order resources when resourceOrder doesn't decide
export const DEFAULT_RESOURCE_ORDER: OrderSpec<unknown>[] = parseFieldSpecs('id,title')

export function flattenResources(
  resourceStore: ResourceHash,
  orderSpecs: OrderSpec<ResourceApi>[],
): Resource[] {
  const hierarchy = buildResourceHierarchy(resourceStore, orderSpecs)
  const resResources: Resource[] = []

  flattenResourceHierarchy(hierarchy as ResourceNode[], resResources)
  return resResources
}

function flattenResourceHierarchy(
  resourceNodes: ResourceNode[],
  resResources: Resource[],
): void {
  for (const node of resourceNodes) {
    resResources.push(node.entity)
    flattenResourceHierarchy(node.children, resResources)
  }
}

// Utils
// -------------------------------------------------------------------------------------------------

export function createEntityId(entity: Resource | Group): string {
  return isEntityGroup(entity) ? createGroupId(entity) : entity.id
}

export function createGroupId(group: Group): string {
  return group.id || buildGroupId(buildGroupIdPath([], group.spec.field, group.value))
}

export function isEntityGroup(entity: Resource | Group): entity is Group {
  return Boolean((entity as Group).spec)
}

export function isGroupsEqual(group0: Group, group1: Group) {
  return createGroupId(group0) === createGroupId(group1)
}

function buildGroupIdPath(
  parentPath: GroupIdPath,
  field: string | undefined,
  value: any,
): GroupIdPath {
  return parentPath.concat([[field, value]])
}

function buildGroupId(path: GroupIdPath): string {
  return JSON.stringify(path)
}
