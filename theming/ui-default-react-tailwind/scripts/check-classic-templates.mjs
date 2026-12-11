/*
Checks Classic's hand-compiled files (see "Classic's Size Variables" in theming/PIPELINE.md):
1. The Tailwind fork templates and the compiled Tailwind components have no size variables.
2. Every class in the plain-CSS fork templates has a rule in theme.css, which is what those forks get.

That the Tailwind fork templates are the plain-CSS ones with each size variable replaced is checked by
@fullcalendar/theme-fork's tests (tests/classic-sizes.test.ts), with the table its Tailwind forks use.
*/
import { readFileSync } from 'node:fs'

const themeCss = readFileSync(
  new URL('../../../standard/packages/preact/src/themes/classic/theme.css', import.meta.url),
  'utf8',
)
const sizesBlock = themeCss.match(/^:where\(:root\) \{([^}]*)\}/m)[1]
const sizeVars = new Set(sizesBlock.match(/--fc-classic-[a-z-]+/g)) // includes the one only in a comment
const definedClasses = new Set(
  [...themeCss.matchAll(/\.((?:\\.|[\w-])+)/g)].map((match) => match[1].replace(/\\(.)/g, '$1')),
)

const errors = []

for (const name of ['event-calendar', 'scheduler']) {
  const plainCssTemplate = readCompiled(`${name}-simple.tsx`)

  for (const file of [`${name}.tsx`, `${name}-simple-tailwind.tsx`]) {
    for (const varName of new Set(readCompiled(file).match(/--fc-classic-[a-z-]+/g))) {
      if (sizeVars.has(varName)) {
        errors.push(`${file}: uses the size variable ${varName}`)
      }
    }
  }

  for (const className of getClassNames(plainCssTemplate)) {
    if (!definedClasses.has(className)) {
      errors.push(`${name}-simple.tsx: theme.css has no rule for ${className}`)
    }
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}

function readCompiled(file) {
  return readFileSync(new URL(`../src/theme-classic/_compiled/${file}`, import.meta.url), 'utf8')
}

/*
The words in the string literals that look like classes. One-word utilities (ex: 'flex') look like any
other string, so they aren't checked.
*/
function getClassNames(code) {
  const classNames = new Set()

  for (const [, literal] of code.matchAll(/('[^'\n]*'|"[^"\n]*"|`[^`]*`)/g)) {
    for (const word of literal.slice(1, -1).replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) {
      if (/[-:[]/.test(word) && !/^(var\(|https?:|@|\.)/.test(word)) {
        classNames.add(word)
      }
    }
  }

  return classNames
}
