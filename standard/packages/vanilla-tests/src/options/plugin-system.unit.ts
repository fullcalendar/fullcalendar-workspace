import { expect, it } from 'vitest'
import { buildPluginHooks } from '../../../preact/src/plugins/plugin-system'
import type { PluginInput } from '../../../preact/src/plugins/plugin-types'

it('combines each plugin once, before its dependencies and global plugins', () => {
  const dependency: PluginInput = {
    name: 'dep',
    initialView: 'other',
    contextInit: () => 1,
    views: { dayGrid: { eventClass: 'dep' } },
    premiumReleaseDate: '2026-02-01',
    optionDefaults: { firstDay: 1 },
  }
  const plugin: PluginInput = {
    name: 'main',
    deps: [dependency],
    initialView: 'preferred',
    contextInit: async () => {},
    views: { dayGrid: { eventClass: 'main' } },
    premiumReleaseDate: '2026-01-01',
    optionDefaults: { firstDay: 0 },
  }
  const global: PluginInput = {
    name: 'global', contextInit: () => {}, views: { dayGrid: { eventClass: 'global' } },
  }
  const hooks = buildPluginHooks([plugin, dependency], [global, plugin])
  expect(hooks.contextInit).toEqual([plugin.contextInit, dependency.contextInit, global.contextInit])
  expect(hooks.initialView).toBe('preferred')
  expect(hooks.optionDefaults).toEqual([plugin.optionDefaults, dependency.optionDefaults])
  expect(hooks.views.dayGrid).toMatchObject({ eventClass: 'main dep global' })
  expect(hooks.premiumReleaseDate).toEqual(new Date('2026-02-01'))
  expect(hooks.elementDraggingImpl).toBeUndefined()
  expect(hooks.scrollerSyncerClass).toBeNull()
})
