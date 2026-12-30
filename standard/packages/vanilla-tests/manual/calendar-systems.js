document.body.insertAdjacentHTML('afterbegin', `
  <header>
    <div id="controls">
      <label>Calendar system
        <select id="system">
          <option value="">Default (v7)</option>
        </select>
      </label>
      <label>Locale
        <select id="locale"></select>
      </label>
      <output id="range"></output>
    </div>
  </header>
  <main>
    <div id="calendar"></div>
    <footer>
      <strong>Calendar examples</strong>
      <p><button type="button" data-system="hebrew" data-view="multiMonthYear" data-date="2024-03-25">Hebrew leap year</button>
        — Year 5784 has 13 months, including Adar I and Adar II.</p>
      <p><button type="button" data-system="persian" data-date="2024-03-20">Persian New Year</button>
        — Farvardin 1 falls on March 20, 2024.</p>
      <p>July 7, 2024 is
        <button type="button" data-system="islamic-civil" data-date="2024-07-07">the last day of 1445 in Islamic Civil</button>
        and <button type="button" data-system="islamic-umalqura" data-date="2024-07-07">the first day of 1446 in Umm al-Qura</button>.</p>
    </footer>
  </main>
`)

const initialDate = '2024-03-25'
const systemSelector = document.getElementById('system')
const localeSelector = document.getElementById('locale')
const range = document.getElementById('range')
const names = {
  gregory: 'Gregorian',
  iso8601: 'ISO 8601',
  buddhist: 'Buddhist',
  chinese: 'Chinese',
  coptic: 'Coptic',
  dangi: 'Dangi',
  ethiopic: 'Ethiopic',
  ethioaa: 'Ethiopic (Amete Alem)',
  hebrew: 'Hebrew',
  indian: 'Indian',
  'islamic-civil': 'Islamic (civil)',
  'islamic-tbla': 'Islamic (tabular)',
  'islamic-umalqura': 'Islamic (Umm al-Qura)',
  japanese: 'Japanese',
  persian: 'Persian',
  roc: 'Republic of China',
}

const selected = document.currentScript.dataset.systems
const systems = selected ? ['gregory', 'iso8601', ...selected.split(' ')] : Object.keys(names)
for (const id of systems) {
  const option = new Option(names[id] || id, id)
  if (!supportsSystem(id)) {
    option.disabled = true
    option.text += ' — unavailable in this browser'
  }
  systemSelector.add(option)
}

// Some browsers can format a calendar in Intl but reject it in native Temporal.
function supportsSystem(id) {
  try {
    if (globalThis.Temporal && id !== 'gregory' && id !== 'iso8601') {
      new Temporal.PlainDate(2024, 3, 25, id)
    }
    return new Intl.DateTimeFormat('en', { calendar: id }).resolvedOptions().calendar === id
  } catch {
    return false
  }
}

const calendar = new FullCalendar.Calendar(document.getElementById('calendar'), {
  initialDate,
  initialView: 'dayGridMonth',
  timeZone: 'UTC',
  calendarSystem: systemSelector.value || undefined,
  locale: 'en',
  headerToolbar: {
    left: 'prev,next today',
    center: 'title',
    right: 'multiMonthYear,dayGridMonth,timeGridWeek,listMonth',
  },
  weekNumbers: true,
  navLinks: true,
  events: [
    { title: 'Sprint', start: '2024-03-10', end: '2024-03-14' },
    { title: 'Launch', start: '2024-03-20' },
    { title: 'March 25 meeting', start: '2024-03-25T10:00:00Z', color: '#7540a1' },
    { title: 'Conference', start: '2024-03-30', end: '2024-04-03' },
    { title: 'Review', start: '2024-04-09T14:00:00Z' },
    { title: 'July 7 meeting', start: '2024-07-07T10:00:00Z', color: '#7540a1' },
  ],
  datesSet({ view }) {
    // The end is exclusive. Show the last included day in UTC.
    const lastDay = new Date(view.currentEnd.getTime() - 1)
    range.textContent = 'ISO dates · ' + calendar.formatIso(view.currentStart, true)
      + ' – ' + calendar.formatIso(lastDay, true)
  },
})
calendar.render()

const languages = new Intl.DisplayNames('en', { type: 'language' })
for (const code of calendar.getAvailableLocaleCodes()) {
  localeSelector.add(new Option(languages.of(code) + ' (' + code + ')', code))
}
localeSelector.value = 'en'

systemSelector.addEventListener('change', () => {
  calendar.setOption('calendarSystem', systemSelector.value || undefined)
})
localeSelector.addEventListener('change', () => {
  calendar.setOption('locale', localeSelector.value)
})
for (const button of document.querySelectorAll('footer button')) {
  const { system, view = 'dayGridMonth', date } = button.dataset
  if (!systems.includes(system)) {
    button.closest('p').remove()
    continue
  }
  if (!supportsSystem(system)) {
    button.disabled = true
    button.textContent += ' (unavailable in this browser)'
    continue
  }
  button.addEventListener('click', () => {
    systemSelector.value = system
    calendar.setOption('calendarSystem', system)
    calendar.changeView(view, date)
    document.querySelector('header').scrollIntoView()
  })
}
