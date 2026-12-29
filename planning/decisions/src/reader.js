const articles = [...document.querySelectorAll('article')]
const jump = document.querySelector('.jump select')
const previous = document.getElementById('previous')
const next = document.getElementById('next')
const guide = document.getElementById('decisions-for-you')

function link(control, page) {
  if (page) {
    control.href = '#' + page.id
    control.removeAttribute('aria-disabled')
  } else {
    control.removeAttribute('href')
    control.setAttribute('aria-disabled', 'true')
  }
}

function showPage(focus) {
  const target = document.getElementById(location.hash.slice(1))
  const page = target?.closest('article') || articles[0]
  const status = page.dataset.status
  const group = articles.filter((item) => item.dataset.status === status)
  const index = group.indexOf(page)
  for (const item of articles) {
    item.hidden = item !== page
  }
  jump.value = page.id
  document.getElementById('position').textContent = status + ' · ' + (index + 1) + ' of ' + group.length
  link(previous, group[index - 1])
  link(next, group[index + 1])
  const heading = page.querySelector('h1')
  document.title = heading.textContent + ' · FullCalendar decisions'
  guide.open = target === guide
  if (focus) {
    heading.focus({ preventScroll: true })
  }
  if (target === guide || target?.matches('h4')) {
    target.scrollIntoView()
  } else {
    window.scrollTo(0, 0)
  }
}

jump.addEventListener('change', () => {
  location.hash = jump.value
})
window.addEventListener('hashchange', () => showPage(true))
window.addEventListener('keydown', (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.target === jump) {
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const control = event.key === 'ArrowLeft' ? previous : next
    if (control.hasAttribute('href')) {
      control.click()
    }
  }
})
showPage(false)
