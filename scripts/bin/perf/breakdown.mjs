/*
Per-source-file minified bytes of a package's own code (Preact and the headless packages excluded),
bundled with esbuild from src. usage:
  node breakdown.mjs <repoDir> standard/packages/preact/src all.tsx <out.json>
  node breakdown.mjs <repoDir> premium/packages/preact-scheduler/src all.tsx <out.json>
*/
import { createRequire } from 'module'
import { join } from 'path'
import { writeFileSync, readdirSync } from 'fs'
import { tmpdir } from 'os'
import { gzipSync } from 'zlib'
const [repo, srcRel, entry, outPath] = process.argv.slice(2)
const esbuildDir = readdirSync(join(repo, 'node_modules/.pnpm')).filter((d) => /^esbuild@0\.(2[5-9]|[3-9]\d)\./.test(d)).sort().pop()
const require = createRequire(join(repo, 'node_modules/.pnpm', esbuildDir, 'node_modules/esbuild/package.json'))
const esbuild = require('./lib/main.js')
const src = join(repo, srcRel)
const res = await esbuild.build({
  entryPoints: [join(src, entry)], bundle: true, minify: true, write: false, outdir: join(tmpdir(), 'fc-breakdown'), metafile: true, format: 'esm',
  jsx: 'automatic', jsxImportSource: 'preact', target: 'es2020',
  alias: { 'react': 'preact/compat', 'react-dom': 'preact/compat', 'react-dom/client': 'preact/compat/client', 'react/jsx-runtime': 'preact/jsx-runtime' },
  external: ['preact', 'preact/*', '@full-ui/*', '@fullcalendar/core', '@fullcalendar/core/*', 'temporal-polyfill', 'temporal-polyfill/*', '@fullcalendar/preact', '@fullcalendar/preact/*'],
  loader: { '.module.css': 'local-css', '.css': 'empty' },
  logLevel: 'error',
})
const out = res.outputFiles.find((f) => f.path.endsWith('.js'))
const inputs = Object.values(res.metafile.outputs).find((o) => o.inputs && Object.keys(o.inputs).length > 3).inputs
const files = {}
for (const [p, v] of Object.entries(inputs)) {
  const i = p.indexOf(srcRel)
  files[i >= 0 ? p.slice(i + srcRel.length + 1) : p] = v.bytesInOutput
}
writeFileSync(outPath, JSON.stringify({ total: out.contents.length, gzip: gzipSync(out.contents, { level: 9 }).length, files }))
console.log(srcRel, 'min', out.contents.length, 'gzip', gzipSync(out.contents, { level: 9 }).length)
