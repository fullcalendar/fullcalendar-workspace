// exact moments (UTC). New York: fall back Sun 2026-11-01 02:00 EDT -> 01:00 EST; spring forward Sun 2026-03-08 02:00 EST -> 03:00 EDT
export const WEEKS = {
  fall: {
    date: '2026-11-01',
    events: [
      { id: 'f1', title: 'A 00:30-01:30 EDT (1h)', start: '2026-11-01T04:30:00Z', end: '2026-11-01T05:30:00Z' },
      { id: 'f2', title: 'B 01:30 EDT-01:30 EST (1h)', start: '2026-11-01T05:30:00Z', end: '2026-11-01T06:30:00Z' },
      { id: 'f3', title: 'C 01:00 EST-02:00 EST (1h)', start: '2026-11-01T06:00:00Z', end: '2026-11-01T07:00:00Z' },
      { id: 'f4', title: 'D Mon 01:30-02:30 (1h)', start: '2026-11-02T06:30:00Z', end: '2026-11-02T07:30:00Z' },
      { id: 'f5', title: 'E Sat 01:00-03:00 (2h)', start: '2026-11-07T06:00:00Z', end: '2026-11-07T08:00:00Z' },
    ],
  },
  spring: {
    date: '2026-03-08',
    events: [
      { id: 's1', title: 'P 01:30 EST-03:30 EDT (1h)', start: '2026-03-08T06:30:00Z', end: '2026-03-08T07:30:00Z' },
      { id: 's2', title: 'Q 00:30-04:30 (3h)', start: '2026-03-08T05:30:00Z', end: '2026-03-08T08:30:00Z' },
      { id: 's3', title: 'R Mon 02:00-03:00 (1h)', start: '2026-03-09T06:00:00Z', end: '2026-03-09T07:00:00Z' },
    ],
  },
}
export const week = new URLSearchParams(location.search).get('week') || 'fall'
