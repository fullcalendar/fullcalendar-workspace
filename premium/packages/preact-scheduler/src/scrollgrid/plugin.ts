import { PluginInput } from '@fullcalendar/preact/public-api'
import premiumCommonPlugin from '../premium-common/plugin'

export default {
  name: 'scrollgrid',
  premiumReleaseDate: '<%= releaseDate %>',
  deps: [premiumCommonPlugin],
  hasScrollGrid: true, // allows dayMinWidth
} as PluginInput
