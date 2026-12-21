import test from 'node:test'
import assert from 'node:assert/strict'
import { pnlCalendar, intensity } from '../lib/calendar.js'
import { analyze } from '../lib/workspace.js'
import { exampleWithCharges } from '../lib/examples.js'

const at = (iso, net) => ({ t: Date.parse(iso), net })

test('days sum by close date on the trader clock, Monday first', () => {
  // 2026-06-30 23:30 UTC is 1 July in Kuala Lumpur.
  const rows = [at('2026-06-30T23:30:00Z', 10), at('2026-07-01T02:00:00Z', -4), at('2026-07-06T10:00:00Z', 3)]
  const utc = pnlCalendar(rows)
  assert.deepEqual(utc.months.map(m => m.key), ['2026-06', '2026-07'])
  const kl = pnlCalendar(rows, 480)
  assert.deepEqual(kl.months.map(m => m.key), ['2026-07'])
  const july = kl.months[0]
  // 1 July 2026 is a Wednesday, so two blank cells lead the first week.
  assert.equal(july.weeks[0][0], null)
  assert.equal(july.weeks[0][1], null)
  assert.deepEqual([july.weeks[0][2].day, july.weeks[0][2].net, july.weeks[0][2].n], [1, 6, 2])
  // 6 July is the Monday that starts the second week.
  assert.deepEqual([july.weeks[1][0].day, july.weeks[1][0].net], [6, 3])
  assert.equal(july.weeks[1][1].net, null)
  assert.equal(july.weeks.every(w => w.length === 7), true)
  assert.deepEqual([july.net, july.traded, july.green], [9, 2, 2])
  assert.equal(kl.best.net, 6)
  assert.equal(kl.worst.net, 3)
})

test('the calendar total matches the journal and only the latest months are shown', () => {
  const r = analyze('journal', exampleWithCharges())
  const cal = pnlCalendar(r.rows)
  const sum = cal.months.reduce((a, m) => a + m.net, 0)
  assert.ok(Math.abs(sum - r.net) < 1e-9)
  const spread = Array.from({ length: 15 }, (_, i) => at(new Date(Date.UTC(2025, i, 3)).toISOString(), 1))
  const capped = pnlCalendar(spread, 0, 12)
  assert.equal(capped.months.length, 12)
  assert.equal(capped.hidden, 3)
  assert.equal(capped.months[0].key, '2025-04')
  assert.throws(() => pnlCalendar(spread, 1000), /offset/)
})

test('colour steps keep small days visible and treat zero as flat', () => {
  assert.equal(intensity(null, 10), 0)
  assert.equal(intensity(0.001, 10), 0)
  assert.equal(intensity(0.5, 100), 1)
  assert.equal(intensity(-20, 100), 2)
  assert.equal(intensity(40, 100), 3)
  assert.equal(intensity(-100, 100), 4)
})

test('day cells print whole units and thousands as k', async () => {
  const { compact } = await import('../app/calendar-view.js')
  assert.deepEqual([102.4, -115.29, 0.3, -0.4, 999.4, 1234, -15499, 0].map(compact), ['+102', '-115', '0', '0', '+999', '+1.2k', '-15k', '0'])
})
