import { Grid, ScrollerSyncer } from '@fullcalendar/preact/fullgrid/two-axis'
import { PluginInput } from '@fullcalendar/preact/public-api'
import premiumCommonPlugin from '../premium-common/plugin'

export default {
  name: 'scrollgrid',
  premiumReleaseDate: '<%= releaseDate %>',
  deps: [premiumCommonPlugin],
  horizontalGrid: Grid,
  scrollerSyncerClass: ScrollerSyncer,
} as PluginInput
