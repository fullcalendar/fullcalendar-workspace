/*
terser-minified + gzipped (level 9) sizes of the built script-tag bundles, which include every plugin.
usage: node sizes.mjs <repoDir>   (build first)
*/
import { createRequire } from 'module'
import { readFileSync, existsSync } from 'fs'
import { gzipSync } from 'zlib'
import { join } from 'path'
const repo = process.argv[2]
const require = createRequire(join(repo, 'scripts/package.json'))
const { minify } = require('terser')
const files = {
  'fullcalendar (all/global.js)': 'standard/packages/vanilla/dist/all/global.js',
  'fullcalendar-scheduler (all/global.js)': 'premium/packages/vanilla-scheduler/dist/all/global.js',
  'web-component (all/global.js)': 'standard/packages/web-component/dist/all/global.js',
}
const out = {}
for (const [name, rel] of Object.entries(files)) {
  const p = join(repo, rel)
  if (!existsSync(p)) { out[name] = null; continue }
  const src = readFileSync(p, 'utf8')
  const min = (await minify(src, { compress: true, mangle: true })).code
  out[name] = { raw: src.length, min: min.length, gzip: gzipSync(min, { level: 9 }).length }
}
console.log(JSON.stringify(out))
