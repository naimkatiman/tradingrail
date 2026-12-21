// Turn a Telegram Desktop chat export into a signal CSV that a person reviews
// before any audit. The audit itself still reads only explicit CSV rows or the
// strict single-line template, so nothing here guesses inside a report.

import { templates } from './examples.js'

const ALIASES = {
  GOLD: 'XAUUSD', XAU: 'XAUUSD', XAUUSD: 'XAUUSD',
  SILVER: 'XAGUSD', XAG: 'XAGUSD', XAGUSD: 'XAGUSD',
  BTC: 'BTCUSD', BITCOIN: 'BTCUSD', ETH: 'ETHUSD',
  US30: 'US30', DOW: 'US30', NAS100: 'NAS100', NASDAQ: 'NAS100', US100: 'NAS100',
  SPX500: 'SPX500', US500: 'SPX500', GER40: 'GER40', DAX: 'GER40', OIL: 'USOIL', WTI: 'USOIL', USOIL: 'USOIL'
}
const FX = /^(?:EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY|SGD|HKD|MYR|ZAR|MXN|SEK|NOK|TRY|CNH|XAU|XAG)(?:EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY|SGD|HKD|MYR|ZAR|MXN|SEK|NOK|TRY|CNH)$/
const CRYPTO = /^[A-Z]{2,10}(?:USDT|USDC|USD)$/
const NUM = '(\\d+(?:\\.\\d+)?)'

export const SKIP_REASONS = {
  reply: 'reply to an earlier message',
  noSide: 'no BUY or SELL',
  noSymbol: 'no recognisable symbol',
  noEntry: 'no entry price',
  zone: 'entry is a zone, not one price',
  noStop: 'no stop loss',
  noTarget: 'no take profit',
  geometry: 'stop and target are on the wrong sides of entry',
  duplicate: 'duplicate message id'
}

function plainText(m) {
  const raw = Array.isArray(m.text) ? m.text.map(x => typeof x === 'string' ? x : x?.text ?? '').join('') : m.text
  if (typeof raw !== 'string') return ''
  // Drop emoji and decoration, keep digits, letters, separators that carry meaning.
  return raw.normalize('NFKC').toUpperCase().replace(/[^\x20-\x7E\n]/g, ' ').replace(/[ \t]+/g, ' ')
}

function symbolIn(text, fallback) {
  const tokens = text.replace(/[^A-Z0-9/ \n]/g, ' ').split(/[\s]+/).map(t => t.replace('/', '')).filter(Boolean)
  for (const t of tokens) {
    if (ALIASES[t]) return ALIASES[t]
    if (FX.test(t) || (t.length >= 6 && CRYPTO.test(t))) return t
  }
  return fallback || null
}

/**
 * Extract candidate signals from a Telegram Desktop JSON export.
 * @param {string} text JSON export ("result.json").
 * @param {{ symbol?: string, target?: 'first'|'last', zone?: 'skip'|'first'|'mid' }} options
 */
export function extractTelegram(text, { symbol = '', target = 'first', zone = 'skip' } = {}) {
  const json = JSON.parse(text.replace(/^\uFEFF/, ''))
  const messages = json?.messages
  if (!Array.isArray(messages)) throw Error('Choose a Telegram Desktop chat export (result.json) with a messages list.')
  if (!['first', 'last'].includes(target)) throw Error('Use --target first or last.')
  if (!['skip', 'first', 'mid'].includes(zone)) throw Error('Use --zone skip, first or mid.')
  const fallback = symbol ? String(symbol).trim().toUpperCase() : ''
  const rows = []
  const skipped = Object.fromEntries(Object.keys(SKIP_REASONS).map(k => [k, 0]))
  const ids = new Set()
  let considered = 0
  for (const m of messages) {
    if (m?.type !== 'message' || !m.id || !m.date_unixtime) continue
    const body = plainText(m)
    if (!/\b(?:BUY|SELL)\b/.test(body)) continue
    considered++
    const skip = reason => { skipped[reason]++ }
    if (m.reply_to_message_id) { skip('reply'); continue }
    if (ids.has(String(m.id))) { skip('duplicate'); continue }
    const flat = body.replace(/\n+/g, ' \n ')
    const sideMatch = /\b(BUY|SELL)\b(?:\s+(LIMIT|STOP|NOW|MARKET))?/.exec(flat)
    if (!sideMatch) { skip('noSide'); continue }
    const side = sideMatch[1]
    const kind = sideMatch[2] === 'LIMIT' ? 'limit' : sideMatch[2] === 'STOP' ? 'stop' : 'market'
    const sym = symbolIn(body, fallback)
    if (!sym) { skip('noSymbol'); continue }
    // Entry comes after the side and before any SL/TP; drop tokens such as US30 or TP1
    // so their digits are never read as prices.
    const afterSide = flat.slice(sideMatch.index + sideMatch[0].length)
    const cut = afterSide.search(/\b(?:SL|S\/L|STOP\s*LOSS|STOPLOSS|TP\s*\d?|T\/P|TAKE\s*PROFIT)\b/)
    const segment = (cut >= 0 ? afterSide.slice(0, cut) : afterSide).split('\n')[0]
      .replace(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]+\b/g, ' ')
    const zoneMatch = new RegExp(`${NUM}\\s*(?:-|/|TO|~)\\s*${NUM}`).exec(segment)
    const entryMatch = new RegExp(NUM).exec(segment) ?? new RegExp(`\\bENTRY\\b\\s*[:=@-]?\\s*${NUM}`).exec(flat)
    let entry
    if (zoneMatch) {
      const a = Number(zoneMatch[1]), b = Number(zoneMatch[2])
      if (zone === 'skip') { skip('zone'); continue }
      entry = zone === 'first' ? a : (a + b) / 2
    } else if (entryMatch) entry = Number(entryMatch[1])
    if (!Number.isFinite(entry)) { skip('noEntry'); continue }
    const stopMatch = new RegExp(`\\b(?:SL|S/L|STOP\\s*LOSS|STOPLOSS)\\b\\s*[:=@-]?\\s*${NUM}`).exec(flat)
    if (!stopMatch) { skip('noStop'); continue }
    const targets = [...flat.matchAll(new RegExp(`\\b(?:TP|T/P|TAKE\\s*PROFIT)\\s*\\d?\\b\\s*[:=@-]?\\s*${NUM}`, 'g'))].map(x => Number(x[1]))
    if (!targets.length) { skip('noTarget'); continue }
    const stop = Number(stopMatch[1])
    const tp = target === 'last' ? targets.at(-1) : targets[0]
    const dir = side === 'BUY' ? 1 : -1
    if (dir * (entry - stop) <= 0 || dir * (tp - entry) <= 0) { skip('geometry'); continue }
    ids.add(String(m.id))
    rows.push({
      id: String(m.id),
      time: new Date(Number(m.date_unixtime) * 1000).toISOString(),
      symbol: sym, side, kind, entry, stop, target: tp, expires: '',
      edited: Boolean(m.edited || m.edited_unixtime),
      note: targets.length > 1 ? `TP${target === 'last' ? targets.length : 1} of ${targets.length}` : ''
    })
  }
  rows.sort((a, b) => a.time.localeCompare(b.time))
  return { rows, considered, skipped }
}

export function extractedCsv(rows) {
  const header = templates.signals + ',note'
  const cols = header.split(',')
  return [header, ...rows.map(r => cols.map(c => String(r[c] ?? '')).join(','))].join('\n') + '\n'
}
