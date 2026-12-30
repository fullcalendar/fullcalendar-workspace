import { describe, expect, it } from 'vitest'
import { compareByFieldSpecs, flexibleCompare, parseFieldSpecs } from '@fullcalendar/preact/protected-api'
import { buildResourceHierarchy, flattenResources } from '../../../preact-scheduler/src/resource/resource-hierarchy'

type Fields = { id: string, parentId?: string, title?: string, [prop: string]: any }

// a resource store, enumerated in the order given (ids here aren't integer-like, which enumerate first)
function buildStore(inputs: Fields[]): any {
  const store: any = {}

  for (const { id, parentId = '', title = '', ...extendedProps } of inputs) {
    store[id] = { id, parentId, title, businessHours: null, ui: {}, extendedProps }
  }

  return store
}

// a tree as nested arrays: a resource's id, or a group's value, then its children
function summarize(nodes: any[]): any[] {
  return nodes.map((node) => {
    const label = node.resourceFields ? node.entity.id : { group: node.entity.value, id: node.entity.id }

    return node.children.length ? [label, summarize(node.children)] : label
  })
}

function buildIds(inputs: Fields[], order: any = 'id,title'): string[] {
  return flattenResources(buildStore(inputs), parseFieldSpecs(order)).map((resource) => resource.id)
}

describe('buildResourceHierarchy', () => {
  describe('ordering resources', () => {
    const rooms = [
      { id: 'b', title: 'One', floor: 2 },
      { id: 'a2', title: 'Three', floor: 1 },
      { id: 'a', title: 'Four', floor: 3 },
      { id: 'b2', title: 'Two', floor: 0 },
    ]

    it.each([
      ['by id, then title', 'id,title', ['a', 'a2', 'b', 'b2']],
      ['by a field', 'floor', ['b2', 'a2', 'b', 'a']],
      ['descending', '-floor', ['a', 'b', 'a2', 'b2']],
      ['by a function', (r0: any, r1: any) => r1.floor - r0.floor, ['a', 'b', 'a2', 'b2']],
    ])('%s', (_desc, order, expected) => {
      expect(buildIds(rooms, order)).toEqual(expected)
    })

    it('keeps store order with no order specs', () => {
      expect(flattenResources(buildStore(rooms), []).map((resource) => resource.id))
        .toEqual(['b', 'a2', 'a', 'b2'])
    })

    it('keeps store order among ties', () => {
      const ties = [
        { id: 'd', floor: 1 },
        { id: 'c', floor: 0 },
        { id: 'b', floor: 1 },
        { id: 'a', floor: 0 },
      ]

      expect(buildIds(ties, 'floor')).toEqual(['c', 'a', 'd', 'b'])
      expect(buildIds(ties, '-floor')).toEqual(['d', 'b', 'c', 'a'])
    })

    it('puts integer-like ids first among ties, as the store enumerates them', () => {
      expect(buildIds([{ id: 'x' }, { id: '10' }, { id: '9' }], 'title')).toEqual(['9', '10', 'x'])
    })

    it('puts missing values last', () => {
      expect(buildIds([{ id: 'a' }, { id: 'b', floor: 2 }, { id: 'c', floor: 1 }], 'floor'))
        .toEqual(['c', 'b', 'a'])
    })
  })

  describe('nesting resources', () => {
    it('orders children under their parent, wherever they are in the store', () => {
      const hierarchy = buildResourceHierarchy(buildStore([
        { id: 'c2', parentId: 'c' },
        { id: 'b' },
        { id: 'c1', parentId: 'c' },
        { id: 'c' },
        { id: 'c1b', parentId: 'c1' },
        { id: 'c1a', parentId: 'c1' },
        { id: 'a' },
      ]), parseFieldSpecs('id'))

      expect(summarize(hierarchy)).toEqual(['a', 'b', ['c', [['c1', ['c1a', 'c1b']], 'c2']]])
    })

    it('orders children that come before their parent in the store, ties in store order', () => {
      const hierarchy = buildResourceHierarchy(buildStore([
        { id: 'z', parentId: 'p', rank: 1 },
        { id: 'a', parentId: 'p', rank: 1 },
        { id: 'b', parentId: 'p', rank: 0 },
        { id: 'p' },
      ]), parseFieldSpecs('rank'))

      expect(summarize(hierarchy)).toEqual([['p', ['b', 'z', 'a']]])
    })

    it('never compares resources of different parents', () => {
      const compared: string[] = []
      const order = (r0: any, r1: any) => {
        compared.push([r0.parentId, r1.parentId].join('|'))
        return r0.id.localeCompare(r1.id)
      }

      buildResourceHierarchy(buildStore([
        { id: 'a' }, { id: 'b' }, { id: 'a1', parentId: 'a' }, { id: 'a2', parentId: 'a' }, { id: 'b1', parentId: 'b' },
      ]), parseFieldSpecs(order))

      expect(new Set(compared)).toEqual(new Set(['|', 'a|a']))
    })

    // the current rule. see planning/follow-ups.md
    it('leaves out a resource whose parent does not exist, and its children', () => {
      expect(buildIds([{ id: 'a' }, { id: 'b', parentId: 'nope' }, { id: 'b1', parentId: 'b' }])).toEqual(['a'])
    })
  })

  describe('grouping', () => {
    function buildGroups(inputs: Fields[], order: string, groupSpecs: any[]) {
      return summarize(buildResourceHierarchy(buildStore(inputs), parseFieldSpecs(order), groupSpecs))
    }

    it.each([1, -1, 0])('keeps one key per mixed group through reorder (order %i)', order => {
      const values = [null, undefined, 0, '', 1, 0, ['A'], ['A']]
      for (let i = 0; i < values.length; i += 1) {
        values.push(values.shift())
        const groups = buildGroups(values.map((g, n) => ({ id: 'r' + n, g })), 'id', [{ field: 'g', order }])
        expect(groups).toHaveLength(6)
        expect(new Set(groups.map(([group]) => group.id)).size).toBe(6)
      }
    })

    it('places an unordered group by its first member in the store, not in the order', () => {
      expect(buildGroups([{ id: 'z', g: 'B' }, { id: 'y', g: 'A' }, { id: 'a', g: 'B' }], 'id', [{ field: 'g' }]))
        .toEqual([
          [{ group: 'B', id: '[["g","B"]]' }, ['a', 'z']],
          [{ group: 'A', id: '[["g","A"]]' }, ['y']],
        ])
    })

    it('orders groups that have an order', () => {
      const inputs = [{ id: 'z', g: 'B' }, { id: 'y', g: 'A' }, { id: 'a', g: 'C' }]

      expect(buildGroups(inputs, 'id', [{ field: 'g', order: 1 }]).map((group) => group[0].group))
        .toEqual(['A', 'B', 'C'])
      expect(buildGroups(inputs, 'id', [{ field: 'g', order: -1 }]).map((group) => group[0].group))
        .toEqual(['C', 'B', 'A'])
    })

    it('takes an ordered group\'s value and id from its first member in the store', () => {
      expect(buildGroups([{ id: 'z', g: 1 }, { id: 'a', g: '1' }], 'id', [{ field: 'g', order: 1 }]))
        .toEqual([[{ group: 1, id: '[["g",1]]' }, ['a', 'z']]])
    })

    it('finds groups in store order, when the values don\'t order consistently', () => {
      const groups = buildGroups(
        [{ id: 'z', g: null }, { id: 'b', g: 1 }, { id: 'a', g: 0 }],
        'id',
        [{ field: 'g', order: 1 }],
      )

      expect(groups.map((group) => group[0].group)).toEqual([0, 1, null])
    })

    it('gives each group its spec, and each resource its fields', () => {
      const groupSpec = { field: 'g' }
      const [groupNode] = buildResourceHierarchy(
        buildStore([{ id: 'a', title: 'Room', g: 'A' }]),
        [],
        [groupSpec],
      ) as any[]

      expect(groupNode.entity.spec).toBe(groupSpec)
      expect(groupNode.children[0].resourceFields).toEqual({ id: 'a', parentId: '', title: 'Room', businessHours: null, g: 'A' })
    })

    it('nests a group per spec, with its ancestors in its id, and resources under the innermost', () => {
      expect(buildGroups(
        [
          { id: 'r4', building: 'B', floor: 1 },
          { id: 'r3', building: 'A', floor: 2 },
          { id: 'r2', building: 'A', floor: 1 },
          { id: 'r1', building: 'A', floor: 1 },
          { id: 'r1a', parentId: 'r1', building: 'ignored' },
        ],
        'id',
        [{ field: 'building', order: 1 }, { field: 'floor' }],
      )).toEqual([
        [{ group: 'A', id: '[["building","A"]]' }, [
          [{ group: 2, id: '[["building","A"],["floor",2]]' }, ['r3']],
          [{ group: 1, id: '[["building","A"],["floor",1]]' }, [['r1', ['r1a']], 'r2']],
        ]],
        [{ group: 'B', id: '[["building","B"]]' }, [
          [{ group: 1, id: '[["building","B"],["floor",1]]' }, ['r4']],
        ]],
      ])
    })
  })

  /*
  Until 7.1.5, each resource was inserted into its sorted siblings, scanning from the start. A sort
  gives the same tree whenever the order is a consistent one
  */
  describe('compared with inserting each resource in store order', () => {
    function insertInto(siblings: any[], node: any, orderSpecs: any[]) {
      let i = 0

      while (i < siblings.length && compareByFieldSpecs(siblings[i].resourceFields, node.resourceFields, orderSpecs) <= 0) {
        i += 1
      }

      siblings.splice(i, 0, node)
    }

    function buildByInserting(store: any, orderSpecs: any[], groupSpecs: any[]): any[] {
      const nodes: any = {}
      const topNodes: any[] = []

      for (const id in store) {
        const { ui, extendedProps, ...rest } = store[id]
        nodes[id] = { entity: store[id], resourceFields: { ...extendedProps, ...ui, ...rest }, children: [] }
      }
      for (const id in store) {
        if (store[id].parentId && nodes[store[id].parentId]) {
          insertInto(nodes[store[id].parentId].children, nodes[id], orderSpecs)
        }
      }
      for (const id in store) {
        if (!store[id].parentId) {
          let siblings = topNodes
          const path: any[] = []

          for (const spec of groupSpecs) {
            const value = nodes[id].resourceFields[spec.field]
            let i = 0
            let groupNode: any

            path.push([spec.field, value])
            for (; i < siblings.length; i += 1) {
              const cmp = spec.order
                ? flexibleCompare(value, siblings[i].entity.value) * spec.order
                : (value === siblings[i].entity.value ? 0 : 1)

              if (cmp === 0) {
                groupNode = siblings[i]
              }
              if (cmp <= 0) {
                break
              }
            }
            if (!groupNode) {
              groupNode = { entity: { id: JSON.stringify(path), value, spec }, children: [] }
              siblings.splice(i, 0, groupNode)
            }
            siblings = groupNode.children
          }

          insertInto(siblings, nodes[id], orderSpecs)
        }
      }

      return topNodes
    }

    function createRandom(seed: number): () => number { // mulberry32
      return () => {
        seed = (seed + 0x6D2B79F5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
    }

    const ORDERS = ['id', 'title', 'n,-s', '-s,title,id', 's', '-n', (r0: any, r1: any) => r0.n - r1.n]
    const GROUPINGS = [
      [],
      [{ field: 's' }],
      [{ field: 's', order: 1 }],
      [{ field: 'n', order: -1 }, { field: 'title' }],
      [{ field: 'title' }, { field: 's', order: 1 }, { field: 'n' }],
    ]

    it('gives the same tree for 2,000 random stores with consistent orders', () => {
      const random = createRandom(20261223)
      const pick = (max: number) => Math.floor(random() * max)

      let siblingLists = 0 // lists of two or more children, which the sort has to order

      for (let caseIndex = 0; caseIndex < 2000; caseIndex += 1) {
        const count = pick(40)
        const inputs: Fields[] = []

        for (let i = 0; i < count; i += 1) {
          inputs.push({
            // some integer-like, which the store enumerates first
            id: (random() < 0.3 ? '' : 'r') + i,
            // half have a parent: an earlier resource, so there are no cycles, or rarely a missing one
            parentId: (i && random() < 0.5) ? (random() < 0.05 ? 'nope' : inputs[pick(i)].id) : '',
            title: 'T' + pick(4), // many ties
            n: pick(5), // numbers only, zero included
            s: 'ABC'.charAt(pick(3)), // strings only
          })
        }

        // any store order, so children come before and after their parents
        for (let i = count - 1; i > 0; i -= 1) {
          const j = pick(i + 1)
          const input = inputs[i]
          inputs[i] = inputs[j]
          inputs[j] = input
        }

        const store = buildStore(inputs)
        const orderSpecs = parseFieldSpecs(ORDERS[caseIndex % ORDERS.length] as any)
        const groupSpecs = GROUPINGS[caseIndex % GROUPINGS.length]

        const hierarchy = buildResourceHierarchy(store, orderSpecs, groupSpecs)

        expect(summarize(hierarchy)).toEqual(summarize(buildByInserting(store, orderSpecs, groupSpecs)))

        for (const id in store) {
          if (inputs.filter((input) => input.parentId === id).length > 1) {
            siblingLists += 1
          }
        }
      }

      expect(siblingLists).toBeGreaterThan(3000) // the stores do exercise it
    })

    // With these, each value is "before" the next and the last is before the first, so no order
    // satisfies every comparison. Inserting gave c, a, b. A sort may give that or another order (V8
    // gives a, b, c), and neither is right
    it.each([
      ['numbers and strings in one field', [2, 10, '11']],
      ['a missing value beside a zero', [null, 0, 1]],
    ])('gives every resource, in some order, with %s', (_desc, values) => {
      const store = buildStore(values.map((v, i) => ({ id: 'abc'.charAt(i), v })))
      const orderSpecs = parseFieldSpecs('v')
      const compare = (i: number, j: number) => compareByFieldSpecs({ v: values[i] }, { v: values[j] }, orderSpecs)

      expect([compare(0, 1) <= 0, compare(1, 2) < 0, compare(2, 0) < 0]).toEqual([true, true, true])
      expect(summarize(buildByInserting(store, orderSpecs, []))).toEqual(['c', 'a', 'b'])
      expect(summarize(buildResourceHierarchy(store, orderSpecs)).sort()).toEqual(['a', 'b', 'c'])
    })
  })
})
