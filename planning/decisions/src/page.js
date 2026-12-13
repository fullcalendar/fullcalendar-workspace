// marks the section being read in the sidebar, and closes the small-screen menu on a jump
const links = new Map([...document.querySelectorAll('nav .current ul a')].map((a) => [a.hash.slice(1), a]))
const headings = [...document.querySelectorAll('main h2')]

function markCurrent() {
  let current = headings[0]
  for (const heading of headings) {
    if (heading.getBoundingClientRect().top < innerHeight * 0.3) {
      current = heading
    }
  }
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) {
    current = headings[headings.length - 1]
  }
  for (const [id, link] of links) {
    link.classList.toggle('reading', current && id === current.id)
  }
}

addEventListener('scroll', markCurrent, { passive: true })
addEventListener('resize', markCurrent)
document.querySelector('nav').addEventListener('click', (ev) => {
  if (ev.target.closest('a')) {
    document.getElementById('menu').checked = false
  }
})
markCurrent()
