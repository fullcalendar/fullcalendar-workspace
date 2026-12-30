import { printRenderer } from '@fullcalendar/preact/fullgrid/print'
import { PluginInput } from '@fullcalendar/preact/public-api'
import premiumCommonPlugin from '../premium-common/plugin'
import { contextInit } from './print-listeners'

export default {
  printRenderer,
  name: 'adaptive',
  premiumReleaseDate: '<%= releaseDate %>',
  deps: [premiumCommonPlugin],
  contextInit,
} as PluginInput
