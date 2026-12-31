// Numeric inputs use a decimal point. Local wall times require an explicit file offset.
export const FILE_LIMIT = 24 * 1024 * 1024

const isHtml = bytes => /^\s*<(?:!doctype html|html|head|body|meta|table|div)\b/i
  .test(new TextDecoder('latin1').decode(new Uint8Array(bytes, 0, Math.min(256, bytes.byteLength))))

// Some exporters write UTF-16 with no byte order mark. Plain text then has a zero in every other
// byte, which UTF-8 would read as NUL characters. Look at the first 512 bytes only.
function bareUtf16(bytes) {
  const head = new Uint8Array(bytes, 0, Math.min(512, bytes.byteLength & ~1))
  if (head.length < 8) return null
  let even = 0, odd = 0
  for (let i = 0; i < head.length; i += 2) { if (head[i] === 0) even++; if (head[i + 1] === 0) odd++ }
  const half = head.length / 2
  return odd > half * 0.6 && even === 0 ? 'utf-16le' : even > half * 0.6 && odd === 0 ? 'utf-16be' : null
}

export function decode(bytes) {
  if (bytes.byteLength > FILE_LIMIT) throw Error('Choose a file up to 24 MiB.')
  const magic = new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength))
  const starts = sig => sig.every((b, i) => magic[i] === b)
  // Name the usual wrong picks before reading them as text.
  if (starts([0x50, 0x4b, 0x03, 0x04])) throw Error('This is a ZIP file, such as an Excel workbook. Save the sheet as CSV, or choose the HTML report, or unzip it first.')
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) throw Error('This is a PDF. Choose the HTML or CSV export instead: in MetaTrader, Report, HTML.')
  if (starts([0xd0, 0xcf, 0x11, 0xe0])) throw Error('This is an old Excel workbook. Save the sheet as CSV and choose that.')
  const mark = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength))
  const encoding = mark[0] === 255 && mark[1] === 254 ? 'utf-16le'
    : mark[0] === 254 && mark[1] === 255 ? 'utf-16be' : bareUtf16(bytes) ?? 'utf-8'
  // A cut-off UTF-16 file can end on half a character; read the whole characters before it.
  if (encoding !== 'utf-8' && mark[0] !== 255 && mark[0] !== 254 && bytes.byteLength % 2) bytes = bytes.slice(0, bytes.byteLength - 1)
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes)
  } catch {
    // MetaTrader 4 saves statements as Windows ANSI HTML, so a broker or account
    // name such as "Société" is not UTF-8. Only HTML falls back; CSV stays strict.
    if (encoding === 'utf-8' && isHtml(bytes)) return new TextDecoder('windows-1252').decode(bytes)
    throw Error('Export as UTF-8 or UTF-16 text with a byte order mark.')
  }
}

export function number(value, name, min = -1e12, max = 1e12) {
  const s = String(value ?? '').trim()
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) || !Number.isFinite(+s) || +s < min || +s > max) {
    if (/^[+-]?\d{1,3}(?:,\d{3})+$/.test(s)) throw Error('Invalid ' + name + ' ' + s + '. Remove the thousands separator, or use the original export.')
    if (/^[+-]?\d+,\d+$/.test(s)) throw Error('Invalid ' + name + ' ' + s + '. It looks like a decimal comma, which a spreadsheet in some languages writes on saving. Use the original export, or a decimal point.')
    throw Error('Invalid ' + name + '. Use a decimal point and no thousands separators.')
  }
  return +s
}

// A spreadsheet re-save writes dates as 3/11/2025 9:00 or 3/11/2025 9:00 PM, day first or month
// first by the computer's language. One value cannot say which, but a whole column usually can:
// a first number above 12 means day first, a second number above 12 means month first.
const SLASH = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(?:\s*([AaPp])\.?[Mm]\.?)?$/
export function slashOrder(values) {
  let day = false, month = false, any = false
  for (const v of values) {
    const m = SLASH.exec(String(v ?? '').trim())
    if (!m) continue
    any = true
    if (+m[1] > 12) day = true
    if (+m[2] > 12) month = true
  }
  if (!any) return null
  if (day && month) throw Error('The dates mix day-first and month-first forms. Use the original export, or YYYY-MM-DD HH:mm.')
  if (!day && !month) throw Error('Every date in this file could be day first or month first (such as 3/11/2025), so it cannot be read safely. Use the original export, or YYYY-MM-DD HH:mm.')
  return day ? 'dmy' : 'mdy'
}
/** Rewrite one slash date to YYYY-MM-DD HH:mm:ss in the given order. Other values pass unchanged. */
export function fromSlash(value, order) {
  const m = SLASH.exec(String(value ?? '').trim())
  if (!m || !order) return value
  const [, a, b, y, h, i, s = '00', ms = '', ap] = m
  const [d, mo] = order === 'dmy' ? [a, b] : [b, a]
  let hour = +h
  if (ap) {
    if (hour < 1 || hour > 12) throw Error('Invalid 12-hour time ' + value + '.')
    hour = hour % 12 + (/[Pp]/.test(ap) ? 12 : 0)
  }
  const two = n => String(n).padStart(2, '0')
  return `${y}-${two(mo)}-${two(d)} ${two(hour)}:${i}:${s}${ms}`
}

export function timestamp(value, offsetMinutes = 0) {
  const s = String(value ?? '').trim()
  if (/^(?:\d{10}|\d{13})$/.test(s)) return Number(s) * (s.length === 10 ? 1000 : 1)
  // Day-first dotted dates, with an optional GMT+hhmm suffix, are rewritten to the year-first form.
  const day = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(?: GMT([+-]\d\d)(\d\d))?$/.exec(s)
  const text = day ? day[3] + '-' + day[2] + '-' + day[1] + ' ' + day[4] + (day[5] ? day[5] + ':' + day[6] : '') : s
  const parts = /^(\d{4})[-.](\d{2})[-.](\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d\d:\d\d)?$/.exec(text)
  if (!parts && /^\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(s)) throw Error(`The date ${s.slice(0, 24)} could be day first or month first. Dates like this usually come from re-saving in a spreadsheet: use the original export, or YYYY-MM-DD HH:mm.`)
  if (!parts) throw Error('Use YYYY-MM-DD HH:mm:ss, DD.MM.YYYY HH:mm:ss, ISO time or Unix seconds/milliseconds.')
  const [, y, m, d, h, i, sec = '0', ms = '', zone] = parts
  const wall = new Date(Date.UTC(+y, +m - 1, +d, +h, +i, +sec, +ms.padEnd(3, '0')))
  if (+y < 1900 || +y > 2200 || wall.getUTCFullYear() !== +y || wall.getUTCMonth() + 1 !== +m ||
      wall.getUTCDate() !== +d || +h > 23 || +i > 59 || +sec > 59) throw Error('Invalid calendar date or time.')
  let offset = zone === 'Z' ? 0 : offsetMinutes
  if (zone && zone !== 'Z') {
    if (+zone.slice(4) > 59) throw Error('Invalid timezone minutes.')
    offset = (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(4))
  }
  if (!Number.isInteger(offset) || Math.abs(offset) > 840) throw Error('Invalid timezone offset.')
  return wall.getTime() - offset * 60000
}

// A quoted cell may contain separators, doubled quotes or newlines.
export function table(input, cap = 200000) {
  // A trailing tab is the separator before an empty final TSV field.
  const text = input.trimStart()
  if (!text || text.includes('\0') || text.length > FILE_LIMIT) throw Error('Choose a non-empty text file up to 24 MiB.')
  const first = text.slice(0, 8192).split(/\r?\n/, 1)[0]
  const sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ','
  const records = []
  let row = [], cell = '', quoted = false, closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (c === sep || c === '\n' || c === '\r') {
      row.push(cell.trim())
      if (row.length > 80) throw Error('More than 80 columns. Check the delimiter.')
      cell = ''
      closed = false
      if (c !== sep) {
        if (row.some(Boolean)) records.push(row)
        if (records.length > cap + 1) throw Error('Limit the file to ' + cap + ' rows.')
        row = []
      }
    } else if (closed) {
      if (!/\s/.test(c)) throw Error('Unexpected content after a closing quote.')
    } else if (c === '"') {
      if (cell.trim()) throw Error('Unexpected quote in a field.')
      quoted = true
    } else cell += c
    if (cell.length > 8192) throw Error('A field exceeds 8192 characters.')
  }
  if (quoted) throw Error('An opening quote has no matching closing quote.')
  if (records.length < 2) throw Error('Include column headers and at least one data row.')
  const names = records.shift().map(s => s.toLowerCase().replace(/[<>]/g, '').replace(/[\s/.-]+/g, '_'))
  if (names.includes('') || new Set(names).size !== names.length) {
    throw Error('Use distinct column names. Rename repeated Time and Price columns to open_time, close_time, open_price and close_price.')
  }
  return records.map((cells, n) => {
    if (cells.length !== names.length) throw Error('Record ' + (n + 1) + ' has a different number of fields than the header.')
    return Object.fromEntries(names.map((name, i) => [name, cells[i]]))
  })
}

export function mapRows(rows, transform) {
  return rows.map((row, i) => {
    try { return transform(row, i) }
    catch (err) { throw Error('Record ' + (i + 1) + ' · ' + err.message) }
  })
}

export function symbolOf(value) {
  const s = String(value ?? '').trim().toUpperCase().replace('/', '')
  if (!/^[A-Z0-9][A-Z0-9._-]{1,23}$/.test(s)) throw Error('Enter a market symbol, such as XAUUSD.')
  return s
}

export function sideOf(value) {
  if (/^(buy|long)$/i.test(value)) return 1
  if (/^(sell|short)$/i.test(value)) return -1
  throw Error('Side must be BUY or SELL.')
}

// Binance's data downloads (data.binance.vision) have no header row: open time in milliseconds,
// or microseconds since 2025, then open, high, low and close.
function binanceKlines(text) {
  const lines = String(text).replace(/^\uFEFF/, '').trim().split(/\r?\n/)
  if (!/^\d{13}(?:\d{3})?,(?:[\d.]+,){4}/.test(lines[0] ?? '')) return null
  return 'time,open,high,low,close\n' + lines.map(line => {
    const [t, o, h, l, c] = line.split(',')
    return [t.length === 16 ? t.slice(0, 13) : t, o, h, l, c].join(',')
  }).join('\n')
}

export function readMarket(text, { symbol = '', offset = 0, interval = 0 } = {}) {
  const klines = binanceKlines(text)
  const rows = table(klines ?? text)
  if (rows.length && /^\d[\d.]*$/.test(Object.keys(rows[0])[0] ?? '')) throw Error('This price file has no header row. Add one, such as time,open,high,low,close.')
  // MT5 splits date and time into two columns; otherwise one column holds the bar's time.
  const split = 'date' in (rows[0] ?? {}) && 'time' in (rows[0] ?? {})
  const timeKey = split ? null : ['gmt_time', 'time', 'timestamp', 'local_time', 'date'].find(k => k in (rows[0] ?? {}))
  const order = timeKey ? slashOrder(rows.map(r => r[timeKey])) : null
  if (order) mapRows(rows, r => { r[timeKey] = fromSlash(r[timeKey], order) })
  const hasTicks = 'bid' in rows[0] || 'ask' in rows[0]
  const asset = symbolOf(rows[0].symbol ?? symbol)
  let prev = -Infinity
  const counts = new Map()
  const bars = mapRows(rows, r => {
    if (symbolOf(r.symbol ?? asset) !== asset) throw Error('Use a single market per price file.')
    if (hasTicks && 'date' in r && 'time' in r && (!r.date || !r.time)) {
      throw Error('Include the broker date and time for every tick.')
    }
    // A "Gmt time" column is UTC whatever the file offset says. "Local time" follows the usual rule.
    // A daily bar's date alone, as Yahoo Finance and many data sites write it, is that day's 00:00,
    // the bar's open. Only price files take a bare date, never signal or trade times.
    const at = split ? r.date + ' ' + r.time : r[timeKey]
    const when = /^\d{4}-\d{2}-\d{2}$/.test(String(at ?? '').trim()) ? String(at).trim() + ' 00:00' : at
    const t = timeKey === 'gmt_time' ? timestamp(when) : timestamp(when, offset)
    if (t <= prev) throw Error('Sort observations oldest first and resolve duplicate timestamps.')
    if (Number.isFinite(prev)) counts.set(t - prev, (counts.get(t - prev) ?? 0) + 1)
    prev = t
    if (hasTicks) {
      if (!r.bid || !r.ask) throw Error('Export paired bid and ask prices for every tick. Missing quotes cannot be filled.')
      const bid = number(r.bid, 'bid', 1e-10)
      const ask = number(r.ask, 'ask', bid)
      const mid = (bid + ask) / 2
      return { t, o: mid, h: mid, l: mid, c: mid, bid, ask }
    }
    const o = number(r.open, 'open', 1e-10), h = number(r.high, 'high', 1e-10)
    const l = number(r.low, 'low', 1e-10), c = number(r.close, 'close', 1e-10)
    if (l > Math.min(o, c) || h < Math.max(o, c)) throw Error('High and low must contain the open and close.')
    return { t, o, h, l, c }
  })
  if (bars.length < 2) throw Error('Provide at least two observations.')
  const inferred = [...counts].sort(([a,n],[b,m]) => m - n || a - b)[0][0]
  const step = hasTicks ? 0 : interval || inferred
  if (!hasTicks && (!Number.isInteger(step) || step < 1000 || [...counts.keys()].some(dt => dt < step))) {
    throw Error('Invalid candle duration or overlapping bars. Set the correct interval.')
  }
  return { symbol: asset, step, bars }
}
