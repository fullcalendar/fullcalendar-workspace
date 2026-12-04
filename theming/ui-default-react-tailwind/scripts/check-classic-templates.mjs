/*
Checks Classic's hand-compiled files (see "Classic's Size Variables" in theming/PIPELINE.md):
1. The Tailwind fork templates are the plain-CSS ones with each size variable replaced, as in TO_PLAIN.
2. The compiled Tailwind components have no size variables either.
3. Every class in the plain-CSS fork templates has a rule in theme.css, which is what those forks get.
*/
import { readFileSync } from 'node:fs'

/*
A Tailwind fork doesn't get theme.css, which declares the size variables, so its template has each
variable's default as a plain utility. Applied in order, with whitespace collapsed.
*/
const TO_PLAIN = [
  // toolbar
  ['text-(length:--fc-classic-toolbar-title-font-size) leading-[calc(2/1.5)]', 'text-2xl'],
  ['font-(--fc-classic-toolbar-title-font-weight)', 'font-bold'],
  ['gap-(--fc-classic-toolbar-gap)', 'gap-3'],
  ['gap-(--fc-classic-toolbar-view-gap)', 'gap-5'],
  [ // no padding by default
    "info.borderlessX ? 'p-(--fc-classic-toolbar-borderless-padding)' : 'p-(--fc-classic-toolbar-padding)'",
    "info.borderlessX && 'px-3'",
  ],

  // buttons
  ['text-(length:--fc-classic-button-font-size) leading-[calc(1.25/0.875)]', 'text-sm'],
  ['p-(--fc-classic-button-padding)', 'px-3 py-2'],
  ['p-(--fc-classic-icon-button-padding)', 'px-2.5 py-2'],
  ['rounded-(--fc-classic-button-radius)', 'rounded-[4px]'],
  ['rounded-s-(--fc-classic-button-radius)', 'rounded-s-[4px]'],
  ['rounded-e-(--fc-classic-button-radius)', 'rounded-e-[4px]'],
  ['opacity-(--fc-classic-button-disabled-opacity)', 'opacity-65'],

  // view. no corners by default
  [" (hasBorderTop && hasBorderX) && 'rounded-t-(--fc-classic-view-radius)',", ''],
  [" (hasBorderBottom && hasBorderX) && 'rounded-b-(--fc-classic-view-radius)',", ''],
  ['text-(length:--fc-classic-day-header-font-size) leading-[calc(1.25/0.875)]', 'text-sm'],
  ['text-(length:--fc-classic-day-number-font-size) leading-[calc(1.25/0.875)]', 'text-sm'],
  ['p-(--fc-classic-day-number-padding)', 'p-1'],
  ['text-(length:--fc-classic-slot-header-font-size) leading-[calc(1.25/0.875)]', 'text-sm'],
  ['border-t-(length:--fc-classic-now-line-width)', 'border-t'],
  ['border-s-(length:--fc-classic-now-line-width)', 'border-s'],

  // events
  ['text-(length:--fc-classic-event-font-size) leading-[calc(1/0.75)]', 'text-xs'],
  ['text-(length:--fc-classic-more-link-font-size) leading-[calc(1/0.75)]', 'text-xs'],
  [' font-(--fc-classic-block-event-title-font-weight)', ''], // inherits the event's weight by default
  ['rounded-(--fc-classic-event-radius)', 'rounded-sm'],
  ['rounded-s-(--fc-classic-event-radius)', 'rounded-s-sm'],
  ['rounded-e-(--fc-classic-event-radius)', 'rounded-e-sm'],
  ['rounded-t-(--fc-classic-event-radius)', 'rounded-t-sm'],
  ['rounded-b-(--fc-classic-event-radius)', 'rounded-b-sm'],
  ['py-(--fc-classic-event-padding)', 'py-px'],
  ['px-(--fc-classic-event-padding)', 'px-px'],
  ['mx-(--fc-classic-event-margin-inline)', 'mx-0.5'],
  ['ms-(--fc-classic-event-margin-inline)', 'ms-0.5'],
  ['me-(--fc-classic-event-margin-inline)', 'me-0.5'],
  ['mb-(--fc-classic-event-margin-bottom)', 'mb-px'],
  ['border-[calc(var(--fc-classic-small-dot-width)/2)]', 'border-4'],
  ['border-[calc(var(--fc-classic-large-dot-width)/2)]', 'border-[5px]'],

  // popover. overflow-hidden is only for the corners
  [
    'rounded-(--fc-classic-popover-radius) overflow-hidden [box-shadow:var(--fc-classic-popover-shadow)]',
    'shadow-md',
  ],
]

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
  const tailwindTemplate = readCompiled(`${name}-simple-tailwind.tsx`)
  const expected = toPlain(plainCssTemplate)
  const actual = collapse(tailwindTemplate)

  if (actual !== expected) {
    let i = 0
    while (actual[i] === expected[i]) {
      i++
    }
    errors.push(
      `${name}-simple-tailwind.tsx: out of sync with ${name}-simple.tsx\n` +
      `  expected: …${expected.slice(Math.max(0, i - 60), i + 80)}…\n` +
      `  actual:   …${actual.slice(Math.max(0, i - 60), i + 80)}…`,
    )
  }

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

function collapse(code) {
  return code.replace(/\s+/g, ' ')
}

function toPlain(code) {
  let plain = collapse(code)

  for (const [withVariables, utilities] of TO_PLAIN) {
    plain = plain.replaceAll(withVariables, utilities)
  }

  return plain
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
