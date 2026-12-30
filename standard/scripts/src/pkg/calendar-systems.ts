import { basename } from 'node:path'
import type { GeneratorFunc } from './utils/bundle-struct.ts'

const generate: GeneratorFunc = ({ pkgDir }) => {
  const source = {
    vanilla: '@fullcalendar/preact',
    'vanilla-w-react': '@fullcalendar/react',
  }[basename(pkgDir)] || 'fullcalendar'
  return `import * as systems from '${source}/calendar-systems'
    FullCalendar.ProtectedApi.registerCalendarSystems(Object.values(systems))`
}

export default generate
