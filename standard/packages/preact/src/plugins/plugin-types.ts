import { Action } from '../store/actions'
import { CalendarDataManagerState, CalendarDerivedData } from '../store/data-types'
import { EventDefMemberAdder } from '../events/event-parse'
import { EventDefMutationApplier, EventMutation } from '../events/event-mutation'
import { EventDef } from '../events/event-def'
import { EventUi } from '../events/event-ui'
import { DateSpan } from '../events/date-span'
import { DragMeta } from '../interactions/drag-meta'
import { Hit } from '../interactions/hit'
import { ViewConfigInputHash } from '../views/view-config'
import { ViewProps } from '../views/view-props'
import { CalendarContentProps } from '../calendar/CalendarInner'
import { CalendarContext } from '../context/CalendarContext'
import type { ValidationScoper } from '../validation/validation'
import { InteractionClass } from '../interactions/interaction'
import { EventSourceDef } from '../event-sources/event-source-def'
import { CmdDateFormatterFunc } from '../datelib/formatting-interface'
import { RecurringType } from '../events/recurring-event'
import { ElementDraggingClass } from '../interactions/ElementDragging'
import type { ReactNode } from 'react'
import { GenericRefiners, GenericListenerRefiners } from '../options/refine'
import { Dictionary } from '../util/object'
import { CalendarOptions } from '../options/options'
import { CalendarData } from '../store/data-types'
import type { printRenderer } from '../fullgrid/print'
import type { Grid } from '../fullgrid/Grid'
import { ScrollerSyncerClass } from '../fullgrid/scroller-types'

// TODO: easier way to add new hooks? need to update a million things

export interface PluginInput {
  // Set only by plugins from an older major version (v6's createPlugin), as a string literal type
  // naming the fix. It can't match `undefined`, so TypeScript prints the message. Keep it first:
  // TypeScript reports the first mismatched property.
  majorVersionError?: undefined
  name: string
  premiumReleaseDate?: string
  deps?: PluginInput[]
  reducers?: ReducerFunc[]
  isLoadingFuncs?: ((state: Dictionary) => boolean)[]
  contextInit?: (context: CalendarContext) => void
  eventRefiners?: GenericRefiners // why not an array like others?
  eventDefMemberAdders?: EventDefMemberAdder[]
  eventSourceRefiners?: GenericRefiners
  isDraggableTransformers?: EventIsDraggableTransformer[]
  eventDragMutationMassagers?: EventDragMutationMassager[]
  eventDefMutationAppliers?: EventDefMutationApplier[]
  dateSelectionTransformers?: DateSelectionJoinTransformer[]
  datePointTransforms?: DatePointTransform[]
  dateSpanTransforms?: DateSpanTransform[]
  views?: ViewConfigInputHash
  viewPropsTransformers?: ViewPropsTransformerClass[]
  validationScoper?: ValidationScoper
  externalDefTransforms?: ExternalDefTransform[]
  viewContainerAppends?: ViewContainerAppend[]
  eventDropTransformers?: EventDropTransformer[]
  componentInteractions?: InteractionClass[]
  calendarInteractions?: CalendarInteractionClass[]
  eventSourceDefs?: EventSourceDef<any>[]
  cmdFormatter?: CmdDateFormatterFunc
  recurringTypes?: RecurringType<any>[]
  initialView?: string
  elementDraggingImpl?: ElementDraggingClass
  optionChangeHandlers?: OptionChangeHandlerMap
  printRenderer?: typeof printRenderer
  horizontalGrid?: typeof Grid
  scrollerSyncerClass?: ScrollerSyncerClass
  // NOTE: the LWC wrapper (standard/packages/lwc-calendar) reads these key
  // names off global-bundle plugin objects (recursing through `deps`) to
  // derive its redispatched DOM events. Restructuring silently breaks it.
  listenerRefiners?: GenericListenerRefiners
  optionRefiners?: GenericRefiners
  dataOptionRefiners?: GenericRefiners // as CALENDAR_DATA_OPTION_REFINERS: not in the refined options
  optionDefaults?: CalendarOptions
  propSetHandlers?: { [propName: string]: (val: any, context: CalendarData) => void } // TODO: make better types
}

export interface PluginHooks {
  premiumReleaseDate: Date | undefined
  reducers: ReducerFunc[]
  isLoadingFuncs: ((state: Dictionary) => boolean)[]
  contextInit: ((context: CalendarContext) => void)[]
  eventRefiners: GenericRefiners
  eventDefMemberAdders: EventDefMemberAdder[]
  eventSourceRefiners: GenericRefiners
  isDraggableTransformers: EventIsDraggableTransformer[]
  eventDragMutationMassagers: EventDragMutationMassager[]
  eventDefMutationAppliers: EventDefMutationApplier[]
  dateSelectionTransformers: DateSelectionJoinTransformer[]
  datePointTransforms: DatePointTransform[]
  dateSpanTransforms: DateSpanTransform[]
  views: ViewConfigInputHash // TODO: parse before gets to this step?
  viewPropsTransformers: ViewPropsTransformerClass[]
  validationScoper: ValidationScoper | null
  externalDefTransforms: ExternalDefTransform[]
  viewContainerAppends: ViewContainerAppend[]
  eventDropTransformers: EventDropTransformer[]
  componentInteractions: InteractionClass[]
  calendarInteractions: CalendarInteractionClass[]
  eventSourceDefs: EventSourceDef<any>[]
  cmdFormatter?: CmdDateFormatterFunc
  recurringTypes: RecurringType<any>[]
  initialView: string
  elementDraggingImpl?: ElementDraggingClass
  optionChangeHandlers: OptionChangeHandlerMap
  printRenderer: typeof printRenderer | null
  horizontalGrid: typeof Grid | null
  scrollerSyncerClass: ScrollerSyncerClass | null
  listenerRefiners: GenericListenerRefiners
  optionRefiners: GenericRefiners
  dataOptionRefiners: GenericRefiners
  optionDefaults: CalendarOptions[]
  propSetHandlers: { [propName: string]: (val: any, context: CalendarData) => void }
}

export type ViewPropsTransformerClass = new() => ViewPropsTransformer

export interface ViewPropsTransformer {
  transform(viewProps: ViewProps, calendarProps: CalendarContentProps): any
}

export type ViewContainerAppend = (context: CalendarContext) => ReactNode

// plugin hooks' function types

export type DatePointTransform = (dateSpan: DateSpan, context: CalendarContext) => any
export type DateSpanTransform = (dateSpan: DateSpan, context: CalendarContext) => any

export type CalendarInteraction = { destroy: () => void }
export type CalendarInteractionClass = { new(context: CalendarContext): CalendarInteraction }

/*
Called when the option changed, with its new value. `forcedNames` are the options named as changed
(resetOptions' second argument), which may have changed in place
*/
export type OptionChangeHandler = (propValue: any, context: CalendarContext, forcedNames: string[]) => void
export type OptionChangeHandlerMap = { [propName: string]: OptionChangeHandler }

// interaction plugin hooks' function types
export type DateSelectionJoinTransformer = (hit0: Hit, hit1: Hit) => any
export type EventDragMutationMassager = (mutation: EventMutation, hit0: Hit, hit1: Hit) => void
export type EventDropTransformer = (mutation: EventMutation, context: CalendarContext, eventDef: EventDef) => Dictionary
export type EventIsDraggableTransformer = (val: boolean, eventDef: EventDef, eventUi: EventUi, context: CalendarContext) => boolean
export type ExternalDefTransform = (dateSpan: DateSpan, dragMeta: DragMeta) => any

// a plugin's slice of the store's state: reduced after the core's, with the same snapshot
export type ReducerFunc = (
  currentState: Dictionary | undefined,
  action: Action | undefined,
  context: CalendarContext & CalendarDataManagerState & CalendarDerivedData, // more than just context
) => Dictionary
