// Daily results by close date on the trader's clock, laid out as calendar months
// with Monday first. Offset is minutes east of UTC.
const DAY = 86400000
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function pnlCalendar(rows, offset = 0, limit = 12) {
  if (!Number.isInteger(offset) || Math.abs(offset) > 840) throw Error('Choose a UTC offset from -840 to 840 minutes.')
  const days = new Map()
  for (const r of rows) {
    const d = Math.floor((r.t + offset * 60000) / DAY)
    const cell = days.get(d) ?? { net: 0, n: 0 }
    cell.net += r.net
    cell.n++
    days.set(d, cell)
  }
  const keys = [...days.keys()].sort((a, b) => a - b)
  const byMonth = new Map()
  for (const d of keys) {
    const date = new Date(d * DAY)
    const key = date.getUTCFullYear() * 12 + date.getUTCMonth()
    if (!byMonth.has(key)) byMonth.set(key, [])
    byMonth.get(key).push(d)
  }
  const all = [...byMonth.keys()].sort((a, b) => a - b)
  const shown = all.slice(-limit)
  const months = shown.map(key => {
    const year = Math.floor(key / 12), month = key % 12
    const first = Date.UTC(year, month, 1) / DAY
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    const lead = (new Date(first * DAY).getUTCDay() + 6) % 7
    const cells = Array.from({ length: lead }, () => null)
    let net = 0, traded = 0, green = 0
    for (let i = 0; i < length; i++) {
      const cell = days.get(first + i)
      cells.push({ day: i + 1, date: (first + i) * DAY, net: cell?.net ?? null, n: cell?.n ?? 0 })
      if (cell) { net += cell.net; traded++; if (cell.net > 0) green++ }
    }
    while (cells.length % 7) cells.push(null)
    const weeks = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return { key: year + '-' + String(month + 1).padStart(2, '0'), label: monthName.format(Date.UTC(year, month, 1)), weeks, net, traded, green }
  })
  const traded = keys.map(d => ({ date: d * DAY, ...days.get(d) }))
  const pick = sign => traded.reduce((best, c) => (best === null || sign * c.net > sign * best.net) ? c : best, null)
  const scale = Math.max(0, ...traded.map(c => Math.abs(c.net)))
  return { months, hidden: all.length - shown.length, best: pick(1), worst: pick(-1), scale, days: traded.length }
}

// Four steps of colour so one huge day never washes out the rest.
export function intensity(net, scale) {
  if (net === null || !scale || Math.abs(net) < 0.005) return 0
  const r = Math.abs(net) / scale
  return r > 0.6 ? 4 : r > 0.3 ? 3 : r > 0.1 ? 2 : 1
}
