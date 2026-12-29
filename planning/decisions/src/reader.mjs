import { examples } from './examples.mjs'

// Keep bookmarks made before the topics were rewritten.
const oldTopics = {
  'p2-month-slots': 'dates-inside-a-month-or-year-slot',
  'p2-last-slot-click': 'a-click-in-a-last-slot-that-is-cut-short',
  'p2-no-valid-date': 'what-the-api-reports-with-no-valid-date',
  'p2-visible-range-hidden': 'a-visiblerange-of-only-hidden-days',
  'p2-7930-order': '7930-waits-for-phase-4',
  'p3-api-moves-locked': 'the-api-and-an-event-that-isnt-editable',
  'p3-unloaded-resource': 'an-event-in-a-resource-that-isnt-loaded',
  'p3-no-resource-view': 'selections-and-events-in-a-view-without-resources',
  'p3-setprop-warning': 'the-warning-for-setprop-resourceid',
  'p3-drag-resize': 'drag-and-resize',
  'p4-theme-props': 'setoption-on-a-copied-theme-component',
  'p4-timezone-resources': 'a-timezone-change-and-resources',
  'p4-early-occurrences': 'recurring-events-drawn-before-a-fetch-answers',
  'p4-third-review': 'what-the-third-review-asked-for',
  'x-edge-starts': 'recurring-events-at-the-views-edge-while-a-request-is-out',
  'x-negative-part-day': 'a-negative-part-day-count',
  'x-setoption-undefined': 'setoption-name-undefined-on-a-plain-option',
  'x-proto-resource': 'a-resource-named-constructor',
  'x-events-read-twice': 'an-events-array-is-read-twice',
  'x-preact10-switch': 'preact-10-code-in-the-vanilla-bundle',
}

export function renderReader({ doc, docs, decisions, read, inline, slug, parse, source }) {
  const pages = []
  const numbers = new Set()
  const [intro, ...sections] = source.split(/^## /m)
  let guide = parse(intro)
  for (const section of sections) {
    const [lead, ...topics] = section.split(/^### /m)
    const [phase, ...description] = lead.split('\n')
    if (!topics.length) {
      guide += parse(description.join('\n'))
      continue
    }
    const first = pages.length
    for (const topic of topics) {
      const [heading, ...lines] = topic.split('\n')
      const [, number, title] = /^(D\d+) · (.+)$/.exec(heading) || []
      if (!number || numbers.has(number)) {
        throw new Error(`Missing or duplicate decision ID in ${heading}`)
      }
      numbers.add(number)
      const text = lines.join('\n')
      const { id, isOpen, answer } = decisions[pages.length] || {}
      const box = `<section class="box ${isOpen ? 'open' : 'decided'}" id="${id}">`
      if (!text.includes(box)) {
        throw new Error(`Expected one decision per topic at ${title}`)
      }
      const [context, rationale] = text.split(box)
      const [scenario, details] = context.split('[[details]]')
      const [opening, after] = scenario.split('[[example]]')
      if (after !== undefined && !examples[id]) {
        throw new Error(`No example for ${id}`)
      }
      let decision = parse(box.replace(` id="${id}"`, '') + rationale)
        .replace('<span class="tag">Open</span> ', '')
      if (isOpen) {
        const letters = []
        decision = decision.replace(/<p>\[\[([A-Z])\]\] (.*?)<\/p>\s*<p>(.*?)<\/p>/gs, (_, letter, label, body) => {
          letters.push(letter)
          const tag = letter === answer ? '<span class="choice-tag">Recommended</span>' : ''
          return `<div class="choice"><span class="letter">${letter}</span><div><div class="choice-title"><strong>${label}</strong>${tag}</div><p>${body}</p></div></div>`
        })
        if (letters.length < 2 || !letters.includes(answer) || !'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.startsWith(letters.join(''))) {
          throw new Error(`Invalid choices for ${number}`)
        }
      }
      const content = parse(opening) +
        (after === undefined ? '' : examples[id] + parse(after)) +
        (details ? `<details><summary>Technical details and evidence</summary>${parse(details)}</details>` : '') +
        decision
      const name = inline(title)
      const aliases = new Set([number, slug(name), oldTopics[id]])
      aliases.delete(undefined)
      aliases.delete(id)
      pages.push({ id, number, phase, name, content, aliases, isOpen })
    }
    const group = pages.slice(first)
    const start = group.find((page) => page.isOpen) || group[0]
    start.aliases.add(slug(phase))
    guide += `<h4><a href="#${start.id}">${phase}</a></h4>${parse(description.join('\n'))}`
  }

  if (pages.length !== decisions.length) {
    throw new Error('Each decision needs its own level-three heading')
  }
  const groups = [pages.filter((p) => p.isOpen), pages.filter((p) => !p.isOpen)]
  const ordered = groups.flat()
  const options = groups.filter((group) => group.length).map((group) => {
    const label = group[0].isOpen ? 'Open' : 'Decided'
    return `<optgroup label="${label} (${group.length})">${group.map(({ id, number, name }) =>
      `<option value="${id}">${number} · ${name.replace(/<[^>]*>/g, '')}</option>`).join('')}</optgroup>`
  }).join('')
  const articles = ordered.map(({ id, number, name, phase, aliases, content, isOpen }, i) => `
<article id="${id}" data-status="${isOpen ? 'Open' : 'Decided'}">
  ${[...aliases].map((alias) => `<span id="${alias}"></span>`).join('')}
  <noscript>
${i ? `<a href="#${ordered[i - 1].id}">${ordered[i - 1].isOpen === isOpen ? '← Previous' : 'Back to open questions'}</a>` : ''}
    ${isOpen ? 'Open' : 'Decided'}
${i + 1 < ordered.length ? `<a href="#${ordered[i + 1].id}">${ordered[i + 1].isOpen === isOpen ? 'Next →' : 'Review recorded decisions'}</a>` : ''}
  </noscript>
  <div class="phase"><a href="#${number}">${number}</a> · ${phase.replace(': ', ' · ')}</div>
  <h1 tabindex="-1"><a href="#${id}">${name}</a></h1>
  ${content}
${isOpen ? `<p class="reply">Reply in chat with ${number} and your choice letter. Paging leaves the decision open.</p>` : ''}
</article>`).join('\n')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${doc.title}</title>
<style>
${read('style.css')}
${read('reader.css')}</style>
<noscript><style>
header { display: none; }
article noscript { display: flex; gap: 16px; margin-bottom: 24px; }
main:has(article:target, article :target) article:not(:target):not(:has(:target)),
main:not(:has(article:target, article :target)) article:not(:first-child) { display: none; }
</style></noscript>
</head>
<body>
<header>
  <div class="toolbar" role="navigation" aria-label="Decision pages">
    <label class="jump">
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <rect x="2" y="4" width="16" height="14" rx="2"/><path d="M2 8h16M6 1v5M14 1v5M5 12h4M11 12h4"/>
      </svg>
      <span id="position" aria-live="polite"></span> <span aria-hidden="true">⌄</span>
      <select aria-label="Jump to an open or decided question">${options}</select>
    </label>
    <a id="previous" aria-label="Previous decision"><span aria-hidden="true">←</span> Previous</a>
    <a id="next" aria-label="Next decision">Next <span aria-hidden="true">→</span></a>
  </div>
</header>
<main>
${articles}
<details id="decisions-for-you">
  <summary>About this review and the four plans</summary>
  ${guide}
  <h4>Earlier decision records</h4>
  <ul>${docs.filter((d) => d !== doc).map((d) => `<li><a href="${d.file}">${d.title}</a></li>`).join('')}</ul>
</details>
</main>
<script>
${read('reader.js')}</script>
</body>
</html>
`
}
