import { DayHeaderInfo } from '@fullcalendar/preact/public-api'
import { useMemo } from 'react'
import { useDayHeaderFormatter, useViewContext, DateFormatter, PlainMs, DateProfile, formatDayString, getDateMeta, Dictionary, ViewContext, DayRange, markerKey } from '@fullcalendar/preact/protected-api'
import { buildDateDataConfigs, buildDateRenderConfig, buildDateRowConfig, CellDataConfig, CellRenderConfig, RowConfig } from '@fullcalendar/preact/protected-api'
import { getResourceApi } from '../resource/api/ResourceApi'
import { ResourceHeaderInput, toResourceHeaderInput } from './model'
import { ResourceDayTableModel } from './projection'
import { Resource } from '../resource/resource'
import { ResourceDayHeaderInfo } from './info-types'

export function useResourceHeaderTiers(
  model: ResourceDayTableModel,
  datesRepDistinctDays: boolean,
  dateProfile: DateProfile,
  todayRange: DayRange,
  blankClassNameGenerator: CellRenderConfig<any>['classNameGenerator'],
  blankRenderProps: Dictionary, // memoized by the view
) {
  const context = useViewContext()
  const { datesAboveResources } = context.options
  const dayHeaderFormat = useDayHeaderFormatter(datesRepDistinctDays, model.colCount)

  return useMemo(
    () => buildResourceRowConfigs(
      toResourceHeaderInput(model, datesAboveResources),
      datesRepDistinctDays,
      dateProfile,
      todayRange,
      dayHeaderFormat,
      context,
      blankClassNameGenerator,
      blankRenderProps,
    ),
    [
      model, datesAboveResources, datesRepDistinctDays, dateProfile, todayRange, dayHeaderFormat,
      context, blankClassNameGenerator, blankRenderProps,
    ],
  )
}

function buildResourceRowConfigs(
  resourceDayTableModel: ResourceHeaderInput,
  datesRepDistinctDays: boolean,
  dateProfile: DateProfile,
  todayRange: DayRange,
  dayHeaderFormat: DateFormatter, // TODO: rename to dateHeaderFormat?
  context: ViewContext,
  blankClassNameGenerator: CellRenderConfig<any>['classNameGenerator'],
  blankRenderProps: Dictionary,
): RowConfig<any, DayHeaderInfo | ResourceDayHeaderInfo>[] {
  let { cols, groups } = resourceDayTableModel

  if (!resourceDayTableModel.resourceCount) {
    return [
      buildDateRowConfig(
        cols.map((col) => col.date),
        datesRepDistinctDays,
        dateProfile,
        todayRange,
        dayHeaderFormat,
        context,
      )
    ]
  }

  if (resourceDayTableModel.dateCount === 1) {
    return [
      buildResourceRowConfig(
        cols.map((col) => col.resource as Resource),
        cols[0]?.date,
        dateProfile,
        todayRange,
        context,
      )
    ]
  }

  if (resourceDayTableModel.datesAboveResources) {
    const resourceDataConfigsPerDate = groups.map((group) => {
      const col = group.cols[0]

      if (!col.resource) {
        return [{
          key: col.key + ':blank',
          dateMarker: col.date,
          blank: {
            classNameGenerator: blankClassNameGenerator,
          },
          renderProps: {
            ...getDateMeta(col.date, context.dateEnv, dateProfile, todayRange),
            isMajor: col.isMajor,
            isNarrow: false, // overridden by the header cell
            view: context.viewApi,
            ...blankRenderProps,
          },
          attrs: {
            'data-date': formatDayString(col.date),
          },
          colSpan: 1,
        }]
      }

      return buildResourceDataConfigs(
        group.cols.map((col) => col.resource as Resource),
        group.date,
        dateProfile,
        todayRange,
        context,
        /* colSpan = */ 1,
        /* isMajorMod = */ group.cols.length,
      )
    })
    const dateRowConfig = buildDateRowConfig(
      groups.map((group) => group.date),
      datesRepDistinctDays,
      dateProfile,
      todayRange,
      dayHeaderFormat,
      context,
      {
        isMajorMod: 1, // each cell is major
        totalDateCnt: resourceDayTableModel.dateCount, // navigation based on the full date range
      },
    )

    for (let i = 0; i < groups.length; i += 1) {
      dateRowConfig.dataConfigs[i].colSpan = groups[i].cols.length
    }

    return [
      // date row
      dateRowConfig,
      // resource row
      {
        isDateRow: false,
        renderConfig: buildResourceRenderConfig(context),
        dataConfigs: [].concat(...resourceDataConfigsPerDate), // flatten
      }
    ]
  } else { // resources above dates
    const dateDataConfigsPerResource = groups.map((group) => {
      const resource = group.resource as Resource

      const resourceApi = getResourceApi(context, resource)
      const resourceApiId = resourceApi.id

      return buildDateDataConfigs(
        group.cols.map((col) => col.date),
        datesRepDistinctDays,
        dateProfile,
        todayRange,
        context,
        {
          keyPrefix: resourceApiId + ':',
          extraRenderProps: { resource: resourceApi },
          extraAttrs: { 'data-resource-id': resourceApiId },
          isMajorMod: group.cols.length,
          totalDateCnt: resourceDayTableModel.dateCount,
        },
      )
    })
    const resourceDataConfigs = groups.map((group) => {
      return buildResourceDataConfigs(
        [group.resource as Resource],
        group.date,
        dateProfile,
        todayRange,
        context,
        /* colSpan = */ group.cols.length,
        /* isMajorMod = */ 1,
      )[0]
    })

    return [
      // resource row
      {
        isDateRow: false,
        renderConfig: buildResourceRenderConfig(context),
        dataConfigs: resourceDataConfigs,
      },
      // date row
      {
        isDateRow: true,
        renderConfig: buildDateRenderConfig(dayHeaderFormat, datesRepDistinctDays, context),
        dataConfigs: [].concat(...dateDataConfigsPerResource), // flatten
      }
    ]
  }
}

/*
Single row, just resources (might be under dates, might not)
*/
function buildResourceRowConfig(
  resources: Resource[],
  dateMarker: PlainMs | undefined,
  dateProfile: DateProfile,
  todayRange: DayRange,
  context: ViewContext,
  colSpan?: number,
  isMajorMod?: number,
): RowConfig<ResourceDayHeaderInfo> {
  return {
    isDateRow: false,
    renderConfig: buildResourceRenderConfig(context),
    dataConfigs: buildResourceDataConfigs(
      resources,
      dateMarker,
      dateProfile,
      todayRange,
      context,
      colSpan,
      isMajorMod
    ),
  }
}

function buildResourceRenderConfig(context: ViewContext): CellRenderConfig<ResourceDayHeaderInfo> {
  const { options } = context

  return {
    generatorName: 'resourceDayHeaderContent',
    customGenerator: options.resourceDayHeaderContent,
    innerClassNameGenerator: options.resourceDayHeaderInnerClass,
    classNameGenerator: options.resourceDayHeaderClass,
    didMount: options.resourceDayHeaderDidMount,
    willUnmount: options.resourceDayHeaderWillUnmount,
    align: options.resourceDayHeaderAlign,
    sticky: options._resourceDayHeaderSticky,
  }
}

function buildResourceDataConfigs(
  resources: Resource[],
  dateMarker: PlainMs | undefined,
  dateProfile: DateProfile | undefined,
  todayRange: DayRange | undefined,
  context: ViewContext,
  colSpan = 1,
  isMajorMod?: number,
): CellDataConfig<any>[] {
  const dateMeta = dateMarker != null
    ? getDateMeta(dateMarker, context.dateEnv, dateProfile, todayRange)
    : {}

  return resources.map((resource, i) => {
    const resourceApi = getResourceApi(context, resource)
    const resourceApiId = resourceApi.id

    return {
      key: (dateMarker != null ? markerKey(dateMarker) + ':' : '') + resource.id,
      dateMarker,
      renderProps: {
        isDisabled: false,
        ...dateMeta,
        resource: resourceApi,
        isMajor: isMajorMod != null && !(i % isMajorMod),
        text: resource.title || resourceApiId || '',
        view: context.viewApi,
      },
      attrs: {
        'data-resource-id': resourceApiId,
        'data-date': dateMarker != null ? formatDayString(dateMarker) : undefined,
      },
      colSpan,
    }
  })
}
