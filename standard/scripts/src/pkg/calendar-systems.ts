import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { GeneratorFunc } from './utils/bundle-struct.ts'

export function getWatchPaths({ pkgDir }: { pkgDir: string }) {
  return [join(pkgDir, '../preact/src/calendar-systems')]
}

const generate: GeneratorFunc = ({ pkgDir, entryGlob }) => {
  const source = {
    vanilla: '@fullcalendar/preact',
    'vanilla-w-react': '@fullcalendar/react',
  }[basename(pkgDir)] || 'fullcalendar'
  if (entryGlob === './calendar-systems-all/global') {
    return `import systems from '${source}/calendar-systems-all'
      Object.assign(FullCalendar.calendarSystems ||= {}, systems)`
  }
  if (entryGlob === './calendar-systems-core/global') {
    return 'FullCalendar.calendarSystems ||= {}'
  }

  const entries: Record<string, string> = {}
  for (const file of readdirSync(getWatchPaths({ pkgDir })[0])) {
    if (file.endsWith('.ts')) {
      const id = basename(file, '.ts')
      const path = `${source}/calendar-systems/${id}`
      entries[id] = entryGlob.endsWith('/global')
        ? `import system from '${path}'
          FullCalendar.calendarSystems['${id}'] = system`
        : `export { default } from '${path}'`
    }
  }
  return entries
}

export default generate
