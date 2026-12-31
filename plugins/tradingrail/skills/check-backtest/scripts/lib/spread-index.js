import { spreadStats } from './spreads.js'
import { fingerprint } from './records.js'

export const SPREAD_SCHEMA = 'tradingrail-spread/0.1'
export const ACCOUNT_TYPES = ['standard', 'raw', 'ecn', 'pro', 'cent', 'other']
const BROKER_RE = /^[A-Za-z0-9][A-Za-z0-9 ._+&-]{1,47}$/
const SYMBOL_RE = /^[A-Z0-9._/-]{2,24}$/
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const HEX64_RE = /^[0-9a-f]{64}$/
const EXPECTED_KEYS = 'accountType,broker,byHour,fromDate,limitation,median,medianBps,medianMid,p95,p95Bps,peak,peakBps,schema,symbol,tickCount,toDate'
const HOUR_KEYS = 'count,hour,median,medianBps,p95,p95Bps'
const LIMITATION = 'Anonymized summary of user-supplied bid/ask ticks. Excludes raw ticks, timestamps, commission, swap and slippage. A matching digest confirms internal consistency, not broker authenticity.'

const cleanZero = n => (n === 0 ? 0 : n)
const cleanPrice = n => cleanZero(Number(n.toPrecision(12)))
const round = (n, dp = 4) => cleanZero(Number(n.toFixed(dp)))

function nearestMedian(values) {
  values.sort((a, b) => a - b)
  return values[Math.ceil(values.length / 2) - 1]
}

function validDate(day) {
  if (typeof day !== 'string' || !DATE_RE.test(day)) return false
  const ms = Date.parse(day + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day
}

export function normalizeBroker(value) {
  if (typeof value !== 'string') throw Error('Enter a broker name (2 to 48 characters).')
  const name = value.trim().replace(/\s+/g, ' ')
  if (!BROKER_RE.test(name)) throw Error('Broker name must be 2 to 48 letters, digits, spaces or . _ + & - characters.')
  return name
}

export function normalizeAccountType(value = 'standard') {
  const type = String(value).trim().toLowerCase()
  if (!ACCOUNT_TYPES.includes(type)) throw Error('Account type must be one of: ' + ACCOUNT_TYPES.join(', ') + '.')
  return type
}

export function normalizeSymbol(value) {
  if (typeof value !== 'string') throw Error('Supply a market symbol.')
  const symbol = value.trim().toUpperCase()
  if (!SYMBOL_RE.test(symbol)) throw Error('Symbol must be 2 to 24 uppercase market characters.')
  return symbol
}

export async function buildSpreadReceipt(market, { broker, accountType = 'standard', symbol } = {}) {
  const stats = spreadStats(market, 1)
  const cleanBroker = normalizeBroker(broker)
  const cleanAccount = normalizeAccountType(accountType)
  const cleanSymbol = normalizeSymbol(symbol || market.symbol || '')
  const allMid = []
  const hourMid = Array.from({ length: 24 }, () => [])
  for (const { t, bid, ask } of market.bars) {
    const mid = (bid + ask) / 2
    allMid.push(mid)
    hourMid[new Date(t).getUTCHours()].push(mid)
  }
  const medianMid = nearestMedian(allMid)
  if (!Number.isFinite(medianMid) || medianMid <= 0) throw Error('Invalid midpoint price.')
  const toBps = (spread, mid) => round((spread / mid) * 10000, 4)
  const byHour = stats.byHour.map(h => {
    const mid = cleanPrice(nearestMedian(hourMid[h.hour]))
    const median = cleanPrice(h.median)
    const p95 = cleanPrice(h.p95)
    return {
      hour: h.hour,
      count: h.count,
      median,
      p95,
      medianBps: toBps(median, mid),
      p95Bps: toBps(p95, mid)
    }
  })
  const fromDate = new Date(market.bars[0].t).toISOString().slice(0, 10)
  const toDate = new Date(market.bars.at(-1).t).toISOString().slice(0, 10)
  const median = cleanPrice(stats.median)
  const p95 = cleanPrice(stats.p95)
  const peak = cleanPrice(stats.peak)
  const cleanMid = cleanPrice(medianMid)
  const body = {
    schema: SPREAD_SCHEMA,
    broker: cleanBroker,
    accountType: cleanAccount,
    symbol: cleanSymbol,
    fromDate,
    toDate,
    tickCount: stats.count,
    median,
    p95,
    peak,
    medianMid: cleanMid,
    medianBps: toBps(median, cleanMid),
    p95Bps: toBps(p95, cleanMid),
    peakBps: toBps(peak, cleanMid),
    byHour,
    limitation: LIMITATION
  }
  return { ...body, sha256: await fingerprint(body) }
}

export async function verifySpreadReceipt(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Spread receipt must be a JSON object.')
  if (typeof doc.sha256 !== 'string' || !HEX64_RE.test(doc.sha256)) throw Error('Missing or malformed receipt sha256.')
  const { sha256, ...body } = doc
  if (Object.keys(body).sort().join(',') !== EXPECTED_KEYS) throw Error('Unexpected or missing receipt fields.')
  if (body.schema !== SPREAD_SCHEMA) throw Error('Unsupported spread receipt schema.')
  if (normalizeBroker(body.broker) !== body.broker) throw Error('Unnormalized broker name.')
  if (normalizeAccountType(body.accountType) !== body.accountType) throw Error('Unsupported account type.')
  if (normalizeSymbol(body.symbol) !== body.symbol) throw Error('Unnormalized symbol.')
  if (!validDate(body.fromDate) || !validDate(body.toDate) || body.fromDate > body.toDate) throw Error('Invalid receipt date range.')
  if (!Number.isSafeInteger(body.tickCount) || body.tickCount < 1) throw Error('Invalid tick count.')
  const nums = [body.median, body.p95, body.peak, body.medianMid, body.medianBps, body.p95Bps, body.peakBps]
  if (!nums.every(Number.isFinite) || body.medianMid <= 0) throw Error('Non-finite receipt metrics.')
  if (body.median < 0 || body.p95 < body.median || body.peak < body.p95) throw Error('Spread ordering invariant failed.')
  if (body.medianBps < 0 || body.p95Bps < body.medianBps || body.peakBps < body.p95Bps) throw Error('Basis-point ordering invariant failed.')
  if (Math.abs((body.median / body.medianMid) * 10000 - body.medianBps) > 0.0002 ||
      Math.abs((body.p95 / body.medianMid) * 10000 - body.p95Bps) > 0.0002 ||
      Math.abs((body.peak / body.medianMid) * 10000 - body.peakBps) > 0.0002) {
    throw Error('Basis-point conversion does not match spread and midpoint.')
  }
  if (body.limitation !== LIMITATION) throw Error('Receipt limitation notice was modified.')
  if (!Array.isArray(body.byHour) || !body.byHour.length || body.byHour.length > 24) throw Error('Invalid hourly spread summary.')
  let prevHour = -1, total = 0
  for (const row of body.byHour) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).sort().join(',') !== HOUR_KEYS) {
      throw Error('Malformed hourly spread entry.')
    }
    if (!Number.isInteger(row.hour) || row.hour < 0 || row.hour > 23 || row.hour <= prevHour) throw Error('Hourly entries must be unique ascending UTC hours.')
    if (!Number.isSafeInteger(row.count) || row.count < 1) throw Error('Invalid hourly tick count.')
    if (![row.median, row.p95, row.medianBps, row.p95Bps].every(Number.isFinite) ||
        row.median < 0 || row.p95 < row.median || row.medianBps < 0 || row.p95Bps < row.medianBps) {
      throw Error('Invalid hourly spread metrics.')
    }
    prevHour = row.hour
    total += row.count
  }
  if (total !== body.tickCount) throw Error('Hourly tick counts do not sum to tickCount.')
  const expected = await fingerprint(body)
  if (expected !== sha256) throw Error('Spread receipt digest mismatch.')
  return {
    ok: true,
    schema: body.schema,
    sha256,
    broker: body.broker,
    accountType: body.accountType,
    symbol: body.symbol,
    fromDate: body.fromDate,
    toDate: body.toDate,
    tickCount: body.tickCount,
    medianBps: body.medianBps,
    p95Bps: body.p95Bps,
    peakBps: body.peakBps
  }
}

export async function aggregateSpreadIndex(receipts) {
  if (!Array.isArray(receipts)) throw Error('Receipts must be an array.')
  const seen = new Set()
  const bySymbol = new Map()
  for (const doc of receipts) {
    await verifySpreadReceipt(doc)
    if (seen.has(doc.sha256)) throw Error('Duplicate spread receipt digest: ' + doc.sha256)
    seen.add(doc.sha256)
    let brokers = bySymbol.get(doc.symbol)
    if (!brokers) {
      brokers = new Map()
      bySymbol.set(doc.symbol, brokers)
    }
    const key = doc.broker.toLowerCase() + '::' + doc.accountType
    let bucket = brokers.get(key)
    if (!bucket) {
      bucket = {
        broker: doc.broker,
        accountType: doc.accountType,
        receipts: 0,
        tickCount: 0,
        fromDate: doc.fromDate,
        toDate: doc.toDate,
        weightedMedianBps: 0,
        weightedP95Bps: 0,
        peakBps: 0,
        hours: Array.from({ length: 24 }, () => ({ count: 0, weightedMedianBps: 0, weightedP95Bps: 0 })),
        digests: []
      }
      brokers.set(key, bucket)
    }
    bucket.receipts++
    bucket.tickCount += doc.tickCount
    if (doc.fromDate < bucket.fromDate) bucket.fromDate = doc.fromDate
    if (doc.toDate > bucket.toDate) bucket.toDate = doc.toDate
    bucket.weightedMedianBps += doc.medianBps * doc.tickCount
    bucket.weightedP95Bps += doc.p95Bps * doc.tickCount
    if (doc.peakBps > bucket.peakBps) bucket.peakBps = doc.peakBps
    bucket.digests.push(doc.sha256)
    for (const h of doc.byHour) {
      const slot = bucket.hours[h.hour]
      slot.count += h.count
      slot.weightedMedianBps += h.medianBps * h.count
      slot.weightedP95Bps += h.p95Bps * h.count
    }
  }
  const markets = {}
  for (const symbol of [...bySymbol.keys()].sort()) {
    const entries = [...bySymbol.get(symbol).values()].map(b => ({
      broker: b.broker,
      accountType: b.accountType,
      receipts: b.receipts,
      tickCount: b.tickCount,
      fromDate: b.fromDate,
      toDate: b.toDate,
      medianBps: round(b.weightedMedianBps / b.tickCount, 4),
      p95Bps: round(b.weightedP95Bps / b.tickCount, 4),
      peakBps: round(b.peakBps, 4),
      byHour: b.hours.flatMap((slot, hour) => slot.count ? [{
        hour,
        count: slot.count,
        medianBps: round(slot.weightedMedianBps / slot.count, 4),
        p95Bps: round(slot.weightedP95Bps / slot.count, 4)
      }] : []),
      receiptDigests: b.digests.sort()
    }))
    entries.sort((a, b) => a.medianBps - b.medianBps || a.p95Bps - b.p95Bps || a.broker.localeCompare(b.broker))
    markets[symbol] = entries
  }
  const body = {
    schema: 'tradingrail-spread-index/0.1',
    receiptCount: seen.size,
    symbolCount: Object.keys(markets).length,
    rankingRule: 'Ascending tick-weighted medianBps, then p95Bps, then broker name.',
    markets
  }
  return { ...body, sha256: await fingerprint(body) }
}
