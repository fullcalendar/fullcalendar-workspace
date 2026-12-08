/*
Each module's marginal gzip cost: gzip(bundle) minus gzip(bundle without that module's code). Unlike a
module's own minified size, it shows what the module adds once gzip has matched it against the rest
(duplicated code costs little). The sum overcounts, but it ranks modules, and comparing two checkouts by
concept shows where a gap is. Bundled like breakdown.mjs, but split at esbuild's per-module comments.
usage: node marginal.mjs <repoDir> standard/packages/preact/src all.tsx <out.json>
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
  entryPoints: [join(src, entry)], bundle: true, minifySyntax: true, minifyIdentifiers: true, write: false, outdir: join(tmpdir(), 'fc-marginal'), format: 'esm',
  jsx: 'automatic', jsxImportSource: 'preact', target: 'es2020', legalComments: 'none',
  alias: { 'react': 'preact/compat', 'react-dom': 'preact/compat', 'react-dom/client': 'preact/compat/client', 'react/jsx-runtime': 'preact/jsx-runtime' },
  external: ['preact', 'preact/*', '@full-ui/*', '@fullcalendar/core', '@fullcalendar/core/*', 'temporal-polyfill', 'temporal-polyfill/*', '@fullcalendar/preact', '@fullcalendar/preact/*'],
  loader: { '.module.css': 'local-css', '.css': 'empty' },
  logLevel: 'error',
})
const code = res.outputFiles.find((f) => f.path.endsWith('.js')).text
// split at esbuild's per-module comments: "// <path>"
const parts = []
const re = /^\/\/ (\S+\.(?:tsx?|jsx?|css))$/gm
let m, last = 0, lastName = '(prelude)'
while ((m = re.exec(code))) {
  parts.push([lastName, code.slice(last, m.index)])
  last = m.index + m[0].length; lastName = m[1]
}
parts.push([lastName, code.slice(last)])
// collapse whitespace like a minifier would, roughly
const clean = parts.map(([n, c]) => [n, c.replace(/\n\s*/g, '')])
const all = clean.map((p) => p[1]).join('')
const g = (s) => gzipSync(s, { level: 9 }).length
const total = g(all)
const out = {}
for (let i = 0; i < clean.length; i++) {
  const without = clean.map((p, j) => (j === i ? '' : p[1])).join('')
  const name = clean[i][0].replace(/.*?(src\/)/, '')
  out[name] = { min: clean[i][1].length, marginal: total - g(without) }
}
writeFileSync(outPath, JSON.stringify({ total: all.length, gzip: total, files: out }, null, 1))
console.log(srcRel, 'min~', all.length, 'gzip', total, 'modules', clean.length)
