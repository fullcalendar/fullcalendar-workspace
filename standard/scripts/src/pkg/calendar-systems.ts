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
  const entries: Record<string, string> = {}
  for (const file of readdirSync(getWatchPaths({ pkgDir })[0])) {
    if (file.endsWith('.ts')) {
      const id = basename(file, '.ts')
      const path = `${source}/calendar-systems/${id}`
      entries[id] = entryGlob.endsWith('/global')
        ? `import system from '${path}'
          const systems = FullCalendar.calendarSystems || (FullCalendar.calendarSystems = {})
          systems['${id}'] = system`
        : `export { default } from '${path}'`
    }
  }
  return entries
}

export default generate
