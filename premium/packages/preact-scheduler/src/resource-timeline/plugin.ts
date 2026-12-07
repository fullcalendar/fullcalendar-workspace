import { PluginInput } from '@fullcalendar/preact/public-api'
import premiumCommonPlugin from '../premium-common/plugin'
import timelinePlugin from '../timeline'
import resourcePlugin from '../resource/plugin'
import { DEFAULT_RESOURCE_COLUMNS_WIDTH, ResourceTimelineView } from './components/ResourceTimelineView'

export default {
  name: 'resource-timeline',
  premiumReleaseDate: '<%= releaseDate %>',
  deps: [
    premiumCommonPlugin,
    resourcePlugin,
    timelinePlugin,
  ],
  initialView: 'resourceTimelineDay',
  views: {
    resourceTimeline: {
      type: 'timeline', // inherit configuration
      component: ResourceTimelineView,
      needsResourceData: true,
      resourceColumnsWidth: DEFAULT_RESOURCE_COLUMNS_WIDTH,
      resourcesInitiallyExpanded: true,
      eventResizableFromStart: true, // TODO: not DRY with this same setting in the main timeline config
    },
    resourceTimelineDay: {
      type: 'resourceTimeline',
      duration: { days: 1 },
    },
    resourceTimelineWeek: {
      type: 'resourceTimeline',
      duration: { weeks: 1 },
    },
    resourceTimelineMonth: {
      type: 'resourceTimeline',
      duration: { months: 1 },
    },
    resourceTimelineYear: {
      type: 'resourceTimeline',
      duration: { years: 1 },
    },
  },
} as PluginInput
