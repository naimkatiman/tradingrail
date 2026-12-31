// Prices are midpoint OHLC or simultaneous bid/ask samples. A candle covers
// [t, t + step). A tick is an observation at t. Never fill from a partial bar.
export const defaults = { spread: 1.2, slip: 0.4, fee: 0.5, delay: 0, minutes: 240, gap: 60 }
export const explanations = {
  target: 'The exit quote reached the target.',
  stop: 'The exit quote reached the protective stop.',
  time: 'The holding window ended. The final available closing quote was used.',
  edited: 'The original message is unknown. Excluded from results.',
  missing: 'Price history does not cover the publication time.',
  different: 'Signal and price symbols differ.',
  gap: 'Price history skips part of the active period.',
  overlap: 'A candle spanning the eligibility cutoff touched a relevant level. Touch order is unknown.',
  ambiguous: 'The candle cannot establish the order of relevant prices.',
  invalidated: 'An exit level was reached before a valid entry.',
  missed: 'The first available entry quote was already outside the planned range.',
  expired: 'The entry window closed without an entry.',
  partial: 'A partial final candle cannot establish the result at expiry.',
  manual: 'The practice position closed at the next opening midpoint.',
  limit: 'The session reached its observation limit before a result could be scored.',
  unfinished: 'The file ends before the signal can be resolved.'
}

export function settings(input = {}) {
  const opts = { ...defaults, ...input }
  for (const [key, max] of Object.entries({ spread: 500, slip: 500, fee: 500, delay: 86400, minutes: 43200, gap: 3600 })) {
    if (!Number.isFinite(opts[key]) || opts[key] < 0 || opts[key] > max) throw Error('Invalid ' + key + ' assumption.')
  }
  if (!Number.isInteger(opts.minutes) || opts.minutes < 1 || opts.gap < 1) throw Error('Invalid time horizon.')
  return opts
}

export function lowerBound(bars, time) {
  let lo = 0, hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (bars[mid].t < time) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function halfSpread(bar, opts) {
  return bar.bid == null ? bar.o * opts.spread / 20000 : (bar.ask - bar.bid) / 2
}

// Both sides use the entry reference value for bps fees and slippage.
// Costs are positive magnitudes. Gap-through stops take the worse opening price.
export function result(dir, entry, exit, entryHalf, exitHalf, risk, opts) {
  const gross = dir * (exit - entry) / risk
  const spread = (entryHalf + exitHalf) / risk
  const charges = entry * (opts.fee + opts.slip * 2) / 10000 / risk
  const cost = spread + charges
  return { gross, spread, charges, cost, net: gross - cost }
}

function evaluate(s, market, opts, budget) {
  const { bars, step } = market
  const { t, dir, kind, stop, target } = s
  const ready = t + Math.round(opts.delay * 1000)
  const end = s.until ?? t + opts.minutes * 60000
  const base = { id: s.id, t, symbol: s.symbol, dir, kind, planned: s.entry, stop, target, ready, end }
  // `risked` is the loss at the stop in R after costs, fixed at the fill. Null while nothing is at stake.
  let entryAt = null, entry = null, entryHalf = 0, risked = null
  const outcome = (state, at = null) => ({ ...base, state, at, entryAt, entry, exit: null,
    net: null, gross: null, cost: null, spread: null, charges: null, risked })
  const covered = t >= bars[0].t && t <= bars.at(-1).t + step
  if (s.edited) {
    if (covered) risked = 1 // whatever market it names now, the edit may have changed it
    return outcome('edited')
  }
  if (s.symbol !== market.symbol) return outcome('different')
  if (!covered) return outcome('missing')
  if (ready >= end) return outcome('expired', end)
  const risk = Math.abs(s.entry - stop)
  const finish = (state, at, exit, half) => ({
    ...outcome(state, at), exit, ...result(dir, entry, exit, entryHalf, half, risk, opts)
  })
  const maxGap = step || opts.gap * 1000
  let i = lowerBound(bars, ready)
  const prev = bars[i - 1]
  const stopOrder = kind === 'stop'
  const crosses = (price) => dir * (price - s.entry) * (stopOrder ? 1 : -1) >= 0
  const reachedStop = price => dir * (price - stop) <= 0
  const reachedTarget = price => dir * (price - target) >= 0
  if (step && prev && prev.t + step > ready && kind !== 'market') {
    const side = dir * halfSpread(prev, opts)
    if ([prev.l,prev.h].some(v=>crosses(v + side) || reachedStop(v - side) || reachedTarget(v - side))) {
      return outcome('overlap', prev.t + step)
    }
  }
  if (!bars[i]) return outcome('unfinished')
  for (; i < bars.length; i++) {
    if (--budget.left < 0) throw Error('Too many overlapping observations. Use a shorter period or fewer signals.')
    const b = bars[i]
    if (b.t >= end) {
      if (b.t - bars[i - 1].t > maxGap) return outcome('gap', end)
      if (entry == null) return outcome('expired', end)
      const last = bars[i - 1]
      return finish('time', end, last.c, halfSpread(last, opts))
    }
    if (i && b.t - bars[i - 1].t > maxGap) {
      return outcome('gap', b.t)
    }
    const half = halfSpread(b, opts)
    const adj = dir * half
    const best = dir === 1 ? b.h : b.l
    const worst = dir === 1 ? b.l : b.h
    const closeAt = b.t + step
    let insideBar = false
    if (entry === null) {
      const atOpen = kind === 'market' || crosses(b.o + adj)
      if (!atOpen && (reachedStop(b.o - adj) || reachedTarget(b.o - adj))) return outcome('invalidated', b.t)
      if (!atOpen && closeAt > end) return outcome('partial', end)
      if (!atOpen && !crosses((stopOrder ? best : worst) + adj)) {
        if (reachedStop(worst - adj) || reachedTarget(best - adj)) return outcome('invalidated', closeAt)
        if (closeAt === end) return outcome('expired', end)
        continue
      }
      const price = atOpen ? b.o : s.entry - adj
      if (reachedTarget(price + adj) || reachedStop(price + adj)) return outcome('missed', b.t)
      insideBar = !atOpen
      entryAt = b.t
      entry = price
      entryHalf = half
      risked = Math.max(1, -result(dir, entry, stop + adj, half, half, risk, opts).net)
    }
    if (!insideBar) {
      if (reachedStop(b.o - adj)) return finish('stop', b.t, b.o, half)
      if (reachedTarget(b.o - adj)) return finish('target', b.t, target + adj, half)
    }
    if (closeAt > end) return outcome('partial', end)
    const hitStop = reachedStop(worst - adj)
    const hitTarget = reachedTarget(best - adj)
    if ((hitStop && hitTarget) || (insideBar && (stopOrder ? hitStop : hitTarget))) {
      return outcome('ambiguous', closeAt)
    }
    if (hitStop) return finish('stop', closeAt, stop + adj, half)
    if (hitTarget) return finish('target', closeAt, target + adj, half)
    if (closeAt === end) return finish('time', end, b.c, half)
  }
  return outcome('unfinished')
}

export function verifySignals(signals, market, assumptions = {}) {
  const opts = settings(assumptions)
  const budget = { left: 8000000 }
  return signals.map(s => evaluate(s, market, opts, budget))
}

// Generate entries using only earlier closed bars. Exit outcomes never affect
// which subsequent candidates are recorded.
export function strategySignals(market, { rule = 'breakout', length = 12, reward = 1.5, stopBps = 30 } = {}) {
  if (!market.step) throw Error('The built-in strategies require candles.')
  if (!['breakout','reversion','cross'].includes(rule) || !Number.isInteger(length) || length < 3 || length > 200 ||
      !(reward >= 0.1 && reward <= 10 && stopBps >= 1 && stopBps <= 500)) throw Error('Invalid strategy parameters.')
  const { bars, symbol, step } = market
  const signals = []
  let sum = 0, before = 0, contiguous = 0
  for (let i = 0; i + 1 < bars.length; i++) {
    const bar = bars[i]
    if (i && bar.t !== bars[i - 1].t + step) { contiguous = 0; sum = 0; before = 0 }
    if (contiguous >= length) {
      const delta = bar.c - sum / length
      let dir = 0
      if (rule === 'cross') {
        if (before && delta * before < 0) dir = Math.sign(delta)
      } else {
        let hi = -Infinity, lo = Infinity
        for (let j = i - length; j < i; j++) { hi = Math.max(hi, bars[j].h); lo = Math.min(lo, bars[j].l) }
        dir = bar.c > hi ? 1 : bar.c < lo ? -1 : 0
        if (rule === 'reversion') dir *= -1
      }
      before = delta
      if (dir) {
        const unit = bar.c * stopBps / 10000
        signals.push({ id: 'S' + (i + 1), symbol, t: bar.t + step, entry: bar.c, dir, kind: 'market',
          stop: bar.c - dir * unit, target: bar.c + dir * unit * reward, until: null, edited: false })
        if (signals.length > 5000) throw Error('More than 5000 entries. Reduce the sample or increase the lookback.')
      }
      sum -= bars[i - length].c
    }
    sum += bar.c
    contiguous++
  }
  return signals
}
