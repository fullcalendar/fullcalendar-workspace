/*
Builds the planning documents: each `N-name.md` here becomes a self-contained `../N-name.html`.
Run `npm install` once, then `npm run build`.

Beyond plain Markdown:
- ```ts today path/from/repo.ts      a labeled code block. Labels are in KINDS. The rest is its title
- ::: open id | title | my pick       an open decision, closed by a line of `:::`
- ::: decided id | title | the answer  the same decision, made. It stays in the list
- ::: decided title                   something decided earlier. Also `note`, `bug`
- ::: pair                            two code blocks side by side
- [[decisions]]                       a list of the document's decisions
- [[pager]]                           one decision per level-three heading, with Previous and Next
- [[progress]]                        how many are still open in each document
- [[standalone]]                      the document isn't part of the port in `workflow.md`

`workflow.md` is added to the end of every document that isn't standalone.
*/
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { Marked } from 'marked'
import { createHighlighter } from 'shiki'
import { renderReader } from './reader.mjs'

const KINDS = {
  today: 'Today',
  proposed: 'Proposed sketch',
  draft: 'Draft',
  app: 'App code',
  result: 'Output today',
  wanted: 'Output after',
}

const here = new URL('./', import.meta.url)
const read = (name) => readFileSync(new URL(name, here), 'utf8')
const highlighter = await createHighlighter({
  themes: ['github-light-high-contrast', 'github-dark-default'],
  langs: ['html', 'md', 'jsx', 'ts', 'tsx', 'ini', 'text', 'sh'],
})

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s) => new Marked().parseInline(s)
const slug = (s) => s.toLowerCase().replace(/<[^>]+>|`|&#39;|&quot;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const docs = readdirSync(here).filter((name) => /^\d-.*\.md$/.test(name)).sort().map((name) => {
  const own = read(name)
  const isStandalone = own.includes('[[standalone]]')
  const source = isStandalone ? own.replace('[[standalone]]', '') : `${own}\n${read('workflow.md')}`
  return {
    source,
    isStandalone,
    number: name[0],
    file: name.replace(/\.md$/, '.html'),
    title: source.match(/^# (.+)$/m)[1],
    openCount: (source.match(/^::: open [\w-]+ \|/gm) || []).length,
  }
})

const portedDocs = docs.filter((doc) => !doc.isStandalone)
const openTotal = portedDocs.reduce((sum, doc) => sum + doc.openCount, 0)
const countText = (count) => count ? `${count} open ${count === 1 ? 'decision' : 'decisions'}` : 'All decided'

function renderBoxes(source, isStandalone) {
  const decisions = []

  let text = source.replace(/^::: (\w+) ?(.*)$/gm, (_whole, type, rest) => {
    if (type === 'pair') {
      return '<div class="pair">\n'
    }
    if (rest.includes('|')) {
      const [id, title, answer] = rest.split('|').map((part) => part.trim())
      const isOpen = type === 'open'
      decisions.push({ id, title, answer, isOpen })
      return `<section class="box ${type}" id="${id}">\n<p class="box-title"><span class="tag">${isOpen ? 'Open' : 'Decided'}</span> ${inline(title)}</p>\n` +
        (isOpen ? '' : `<p><strong>Answer: ${inline(answer)}</strong></p>\n`)
    }
    const label = { decided: 'Decided', note: 'Note', bug: 'Bug' }[type]
    if (!label) {
      throw new Error(`Unknown box: ${type}`)
    }
    return `<section class="box ${type}">\n<p class="box-title"><span class="tag">${label}</span> ${inline(rest)}</p>\n`
  })

  // each closing line ends the innermost box still open
  const stack = []
  text = text.split('\n').map((line) => {
    if (line.startsWith('<div class="pair">')) { stack.push('</div>') }
    if (line.startsWith('<section class="box')) { stack.push('</section>') }
    if (line === ':::') { return '\n' + stack.pop() + '\n' }
    return line
  }).join('\n')

  if (stack.length) {
    throw new Error('A box is not closed')
  }

  // the open ones first, apart from the ones already made
  const renderList = (isOpenList) => {
    const items = decisions.filter(({ isOpen }) => isOpen === isOpenList)
    const label = isOpenList ? `Needs your answer: ${items.length}` : `Already decided: ${items.length}`
    return items.length ? `<p class="list-label ${isOpenList ? 'open' : 'decided'}">${label}</p>\n<ul class="decisions ${isOpenList ? 'open' : 'decided'}">\n` +
      items.map(({ id, title, answer }) => (
        `<li><a href="#${id}">${inline(title)}</a><span class="pick">${isOpenList ? 'My pick' : 'Answer'}: ${inline(answer)}</span></li>`
      )).join('\n') + '\n</ul>\n\n' : ''
  }

  const html = text
    .replace('[[decisions]]', renderList(true) + renderList(false) + (isStandalone ? '' :
      'Record answers here, not in the plan files. Those get updated once, after all four documents are decided. ' +
      '[How that works](#how-decisions-get-recorded).\n'))
    .replace('[[progress]]', `<section class="box ${openTotal ? 'open' : 'decided'}">\n` +
      `<p class="box-title">${openTotal ? `Not ready to port: ${countText(openTotal)} left` : 'Ready to port: everything is decided'}</p>\n\n` +
      portedDocs.map((doc) => `- [${doc.title}](${doc.file}): ${countText(doc.openCount).toLowerCase()}`).join('\n') +
      '\n\n</section>\n')

  return { html, decisions }
}

/*
Marks each heading that has decisions under it: how many are open, as a link to the first, or that all
are decided. Also gives each section's decisions, for the sidebar
*/
function markHeadings(body, decisions) {
  const byHeading = {} // heading id -> decisions, for both levels
  let h2, h3

  for (const [, level, headingId, boxId] of body.matchAll(/<h([23]) id="([^"]+)"|<section class="box \w+" id="([^"]+)"/g)) {
    if (level === '2') {
      h2 = headingId
      h3 = undefined
    } else if (level === '3') {
      h3 = headingId
    } else {
      const decision = decisions.find(({ id }) => id === boxId)
      for (const id of [h2, h3]) {
        if (id) { (byHeading[id] ||= []).push(decision) }
      }
    }
  }

  const html = body.replace(/(<h[23] id="([^"]+)">.*?)(<\/h[23]>)/g, (whole, start, id, end) => {
    const own = byHeading[id]
    if (!own) { return whole }
    const open = own.filter(({ isOpen }) => isOpen)
    return start + (open.length
      ? ` <a class="chip open" href="#${open[0].id}">${open.length} to decide</a>`
      : ' <span class="chip decided">Decided</span>') + end
  })

  return { html, byHeading }
}

function renderCode({ text, lang }) {
  const [language, kind = '', ...titleWords] = (lang || 'text').split(' ')
  const title = titleWords.join(' ')

  if (kind && !KINDS[kind]) {
    throw new Error(`Unknown code label: ${kind}`)
  }

  const html = highlighter.codeToHtml(text, {
    lang: language,
    themes: { light: 'github-light-high-contrast', dark: 'github-dark-default' },
    defaultColor: false,
  })
  const isFile = /^(standard|premium)\//.test(title)

  if (isFile && !existsSync(new URL(`../../../${title}`, here))) {
    throw new Error(`No such file: ${title}`)
  }

  const titleHtml = isFile
    ? `<a href="../../${title}">${escapeHtml(title.replace(/^.*\/src\//, '').replace(/^.*\/packages\//, ''))}</a>`
    : inline(title)
  const caption = kind ? `<figcaption><span class="kind">${KINDS[kind]}</span><span>${titleHtml}</span></figcaption>` : ''

  return `<figure class="code ${kind}">${caption}${html}</figure>\n`
}

function renderDoc(doc, index) {
  const sections = []
  const marked = new Marked({
    renderer: {
      code: renderCode,
      image({ href, text }) { // embedded, so the page stays one file
        const data = readFileSync(new URL(`../${href}`, here)).toString('base64')
        return `<img src="data:image/png;base64,${data}" alt="${escapeHtml(text)}">`
      },
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        const id = slug(html)
        if (depth === 2) {
          sections.push({ id, html })
        }
        return depth === 1 ? '' : `<h${depth} id="${id}"><a href="#${id}">${html}</a></h${depth}>\n`
      },
      table(token) {
        const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`
        return `<div class="table"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>\n`
      },
    },
  })
  const { html: source, decisions } = renderBoxes(doc.source, doc.isStandalone)
  if (source.includes('[[pager]]')) {
    return writeDoc(doc, renderReader({
      doc, docs, decisions, read, inline, slug,
      parse: (text) => marked.parse(text),
      source: source.replace('[[pager]]', ''),
    }))
  }
  const { html: body, byHeading } = markHeadings(marked.parse(source), decisions)
  const renderNavDecisions = (id) => byHeading[id] ? `<ul class="nav-decisions">${byHeading[id].map((decision) => (
    `<li><a class="${decision.isOpen ? 'open' : 'decided'}" href="#${decision.id}"><span class="sr">${decision.isOpen ? 'To decide: ' : 'Decided: '}</span>${inline(decision.title)}</a></li>`
  )).join('')}</ul>` : ''

  const nav = docs.map((other) => {
    const isCurrent = other === doc
    const items = isCurrent ? `<ul>${sections.map(({ id, html }) => (
      `<li><a href="#${id}">${html}</a>${renderNavDecisions(id)}</li>`
    )).join('')}</ul>` : ''
    return `<li${isCurrent ? ' class="current"' : ''}><a class="doc" href="${other.file}"${isCurrent ? ' aria-current="page"' : ''}><span class="num">${other.number}</span><span>${other.title}<small>${countText(other.openCount)}</small></span></a>${items}</li>`
  }).join('\n')

  const prev = docs[index - 1]
  const next = docs[index + 1]
  const link = (other, label) => other ? `<a href="${other.file}"><small>${label}</small>${other.title}</a>` : '<span></span>'

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${doc.number}. ${doc.title}</title>
<style>
${read('style.css')}</style>
</head>
<body>
<input type="checkbox" id="menu" aria-label="Show the list of documents and sections">
<label for="menu" class="menu-button">Contents</label>
<nav aria-label="Documents"><ol>
${nav}
</ol>
<p class="key"><span class="open">needs your answer</span><span class="decided">decided</span></p></nav>
<main>
<h1>${doc.title}</h1>
${body}
<footer>${link(prev, 'Previous')}${link(next, 'Next')}</footer>
</main>
<script>
${read('page.js')}</script>
</body>
</html>
`

  return writeDoc(doc, html)
}

function writeDoc(doc, html) {
  // a link to a section that doesn't exist is an error
  for (const [, file, id] of html.matchAll(/href="([\w-]*\.html)?#([\w-]+)"/g)) {
    if (!file && !html.includes(`id="${id}"`)) {
      throw new Error(`${doc.file}: no section #${id}`)
    }
    if (file) { crossLinks.push({ from: doc.file, file, id }) }
  }

  writeFileSync(new URL(`../${doc.file}`, here), html)
  return html
}

const crossLinks = []
const pages = Object.fromEntries(docs.map((doc, index) => [doc.file, renderDoc(doc, index)]))

for (const { from, file, id } of crossLinks) {
  if (!pages[file] || !pages[file].includes(`id="${id}"`)) {
    throw new Error(`${from}: no section ${file}#${id}`)
  }
}

console.log(Object.keys(pages).join('\n'))
