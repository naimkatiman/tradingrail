// Human-readable renderings of CLI reports. JSON stays the default output;
// these are opt-in via --format text|markdown and the GitHub Action summary.

import { edgeSentence } from './edge.js'
import { randomSentence } from './random-entries.js'
import { sharpeSentence } from './sharpe-gate.js'
import { tradeSharpeSentence } from './trade-summary.js'
import { holdsSentence } from './random-holds.js'
import { clockSentence, costSentence, returnSentence } from './clock-check.js'
import { flagLabels } from './portfolio.js'

const r = (value, digits = 2) => Number.isFinite(value) ? (value >= 0 ? '+' : '') + value.toFixed(digits) : 'n/a'
const pct = value => Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : 'n/a'
const plain = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : 'n/a'

/** Pull the headline numbers out of any supported report view. */
export function auditHeadline(doc) {
  const s = doc?.results?.summary ?? {}
  const net = doc?.view === 'journal' ? doc.results.net : s.net
  const share = Number.isFinite(s.gross) && s.gross > 0 && Number.isFinite(s.cost) ? s.cost / s.gross : undefined
  return {
    symbol: doc?.symbol ?? 'n/a',
    view: doc?.view ?? 'n/a',
    source: doc?.source ?? 'n/a',
    signals: s.n,
    winRate: s.rate,
    gross: s.gross,
    cost: s.cost,
    net,
    costShare: share,
    expectancy: s.expectancy ?? (Number.isFinite(s.avg) ? s.avg : undefined),
    drawdown: s.drawdown,
    profitFactor: s.factor,
    holdout: doc?.results?.split?.test,
    ruin: doc?.results?.stress,
    evidence: doc?.evidence,
    beatRandom: doc?.beatRandom,
    sharpeGate: doc?.sharpeGate
  }
}

function verdict(h, failures) {
  if (failures.length) return 'FAIL'
  if (Number.isFinite(h.net) && h.net <= 0) return 'LOSES AFTER COSTS'
  if (h.evidence && h.evidence.status !== 'proven') return 'UNPROVEN'
  // As for trade lists: PASS needs every check that ran to pass, not the luck test alone.
  if (h.beatRandom && h.beatRandom.status !== 'beats') return 'UNPROVEN'
  if (h.sharpeGate && h.sharpeGate.status !== 'pass') return 'UNPROVEN'
  return 'PASS'
}

const money = (value, digits = 2) => Number.isFinite(value) ? (value >= 0 ? '+' : '-') + Math.abs(value).toFixed(digits) : 'n/a'
const day = t => Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : 'n/a'

function journalVerdict(t, failures) {
  if (failures.length) return 'FAIL'
  if (!(t.net > 0)) return 'LOSES'
  if (t.sharpeGate && t.sharpeGate.status !== 'pass') return 'UNPROVEN'
  if (t.randomTrades && t.randomTrades.status !== 'beats') return 'UNPROVEN'
  if (t.clock && t.clock.status !== 'match') return 'UNPROVEN'
  return 'PASS'
}

// A failure whose sentence is already a row is named, not printed a second time.
function failureLines(failures, rows) {
  return failures.map(f => {
    const label = rows.find(([, val]) => val === f)?.[0]
    return '  ✗ ' + (label ? `${label}: failed (see above)` : f)
  })
}

/** Rows for a list of closed trades, in the account's currency. Shared by text and Markdown. */
function journalRows(doc) {
  const t = doc.tradeSummary
  const res = doc.results ?? {}
  const rows = [
    ['Trades', `${t.trades} from ${day(t.from)} to ${day(t.to)}${Number.isFinite(t.winRate) ? ` (win rate ${pct(t.winRate)})` : ''}`],
    ['Net result', money(t.net)],
    ['Per trade', money(t.perTrade)],
    ['Average win / loss', `${money(t.averageWin)} / ${Number.isFinite(t.averageLoss) ? money(-t.averageLoss) : 'n/a'}`],
    ['Profit factor', plain(t.profitFactor)],
    ['Max drawdown', Number.isFinite(t.drawdown) ? '-' + t.drawdown.toFixed(2) : 'n/a'],
    ['Longest losing run', `${t.worstStreak} ${t.worstStreak === 1 ? 'trade' : 'trades'}`]
  ]
  const sessions = (res.sessions ?? []).filter(x => x.n > 0)
  if (sessions.length > 1) {
    const worst = sessions.reduce((a, b) => b.net < a.net ? b : a)
    const label = h => `${String(h).padStart(2, '0')}–${String(h + 8).padStart(2, '0')} UTC`
    rows.push(['Weakest entry hours', `${label(worst.hour)}: ${money(worst.net)} over ${worst.n} ${worst.n === 1 ? 'trade' : 'trades'}`])
  }
  for (const f of res.flags ?? []) {
    if (f.n > 0) rows.push([flagLabels[f.key] ?? f.key, `${f.n} ${f.n === 1 ? 'trade' : 'trades'}, ${money(f.sum)} in total`])
  }
  if (t.stress) {
    rows.push(['Resampled 1,000 times', `if the next trades look like these: drawdown -${t.stress.drawdownMedian.toFixed(2)} typical, deeper than -${t.stress.drawdown95.toFixed(2)} in 5% of runs, and the total ends at or below zero in ${pct(t.stress.losing)}`])
  }
  if (Number.isFinite(t.costInExport?.returnOnPosition)) rows.push(['Return', returnSentence(t.costInExport)])
  if (t.costInExport) rows.push(['Costs in the export', costSentence(t.costInExport)])
  if (t.clock && t.clock.status !== 'match') rows.push(['Clock check', clockSentence(t.clock)])
  if (t.market) rows.push(['Market, buy and hold', `${t.market.move >= 0 ? '+' : ''}${(t.market.move * 100).toFixed(1)}% from ${day(t.market.from)} to ${day(t.market.to)}`])
  if (t.randomTrades) rows.push(['Random trades', (t.clock && t.clock.status !== 'match' ? 'Not judged until the clock check passes. ' : '') + holdsSentence(t.randomTrades)])
  if (t.sharpeGate) rows.push(['Sharpe, last 30%', tradeSharpeSentence(t.sharpeGate, { verdict: t.gated })])
  if (t.sharpeGate?.trials > 1) rows.push(['Versions tried', `${t.sharpeGate.trials}. The last 30% is part of the same export these settings were chosen on, so it is not unseen data.`])
  return rows
}

export function formatAuditText(doc, failures = []) {
  if (doc?.view === 'journal' && doc.tradeSummary) {
    const lines = [
      `TradingRail audit · closed trades · ${doc.source ?? 'n/a'} data · results in account currency`,
      '',
      `  ${'Verdict'.padEnd(24)} ${journalVerdict(doc.tradeSummary, failures)}`,
      ...journalRows(doc).map(([k, val]) => `  ${k.padEnd(24)} ${val}`)
    ]
    if (failures.length) lines.push('', ...failureLines(failures, journalRows(doc)))
    lines.push('', `  Report digest            ${doc.sha256}`, `  ${doc.limitation ?? ''}`.trimEnd())
    return lines.join('\n')
  }
  const h = auditHeadline(doc)
  const lines = [
    `TradingRail audit · ${h.symbol} · ${h.view} · ${h.source} data`,
    '',
    `  Verdict          ${verdict(h, failures)}`,
    `  Signals scored   ${h.signals ?? 'n/a'}${Number.isFinite(h.winRate) ? `  (win rate ${pct(h.winRate)})` : ''}`,
    `  Gross result     ${r(h.gross)} R`,
    `  Modeled costs    ${Number.isFinite(h.cost) ? '-' + plain(h.cost) : 'n/a'} R${Number.isFinite(h.costShare) ? `  (${pct(h.costShare)} of gross)` : ''}`,
    `  Net after costs  ${r(h.net)} R`,
    `  Per signal       ${r(h.expectancy, 3)} R`,
    `  Max drawdown     ${plain(h.drawdown)} R`,
    `  Profit factor    ${plain(h.profitFactor)}`
  ]
  if (h.holdout) lines.push(`  Holdout (unseen) ${r(h.holdout.net)} R over ${h.holdout.n} signals`)
  if (h.ruin && Number.isFinite(h.ruin.p05)) lines.push(`  Bootstrap 5th pct ${r(h.ruin.p05 * 100, 1)}% return over ${h.ruin.horizon} signals`)
  if (h.evidence) lines.push(`  Luck test        ${edgeSentence(h.evidence)}`)
  if (h.beatRandom) lines.push(`  Random entries   ${randomSentence(h.beatRandom)}`)
  if (h.sharpeGate) lines.push(`  Sharpe gate      ${sharpeSentence(h.sharpeGate)}`)
  const shown = [h.evidence && ['Luck test', edgeSentence(h.evidence)], h.beatRandom && ['Random entries', randomSentence(h.beatRandom)], h.sharpeGate && ['Sharpe gate', sharpeSentence(h.sharpeGate)]].filter(Boolean)
  if (failures.length) lines.push('', ...failureLines(failures, shown))
  lines.push('', `  Report digest    ${doc.sha256}`, `  ${doc.limitation ?? ''}`.trimEnd())
  return lines.join('\n')
}

export function formatAuditMarkdown(doc, failures = []) {
  if (doc?.view === 'journal' && doc.tradeSummary) {
    const v = journalVerdict(doc.tradeSummary, failures)
    const icon = v === 'PASS' ? '✅' : v === 'UNPROVEN' ? '⚠️' : '❌'
    const out = [
      `### ${icon} TradingRail trade check: ${v}`,
      '',
      `Closed trades · ${doc.source ?? 'n/a'} data · results in account currency`,
      '',
      '| Metric | Value |',
      '|---|---|',
      ...journalRows(doc).map(([k, val]) => `| ${k} | ${val} |`)
    ]
    if (failures.length) out.push('', ...failures.map(f => `- ❌ ${f}`))
    out.push('', `<sub>Report digest \`${doc.sha256}\`. ${doc.limitation ?? ''}</sub>`)
    return out.join('\n')
  }
  const h = auditHeadline(doc)
  const v = verdict(h, failures)
  const icon = v === 'PASS' ? '✅' : v === 'UNPROVEN' ? '⚠️' : '❌'
  const rows = [
    ['Signals scored', String(h.signals ?? 'n/a') + (Number.isFinite(h.winRate) ? ` (win rate ${pct(h.winRate)})` : '')],
    ['Gross result', r(h.gross) + ' R'],
    ['Modeled costs', (Number.isFinite(h.cost) ? '-' + plain(h.cost) : 'n/a') + ' R' + (Number.isFinite(h.costShare) ? ` (${pct(h.costShare)} of gross)` : '')],
    ['**Net after costs**', `**${r(h.net)} R**`],
    ['Per signal', r(h.expectancy, 3) + ' R'],
    ['Max drawdown', plain(h.drawdown) + ' R'],
    ['Profit factor', plain(h.profitFactor)]
  ]
  if (h.holdout) rows.push(['Holdout (unseen)', `${r(h.holdout.net)} R over ${h.holdout.n} signals`])
  if (h.ruin && Number.isFinite(h.ruin.p05)) rows.push(['Bootstrap 5th percentile return', `${r(h.ruin.p05 * 100, 1)}% over ${h.ruin.horizon} signals`])
  if (h.evidence) rows.push(['Luck test', edgeSentence(h.evidence)])
  if (h.beatRandom) rows.push(['Random entries', randomSentence(h.beatRandom)])
  if (h.sharpeGate) rows.push(['Sharpe gate', sharpeSentence(h.sharpeGate)])
  const out = [
    `### ${icon} TradingRail check: ${v}`,
    '',
    `\`${h.symbol}\` · ${h.view} view · ${h.source} data`,
    '',
    '| Metric | Value |',
    '|---|---|',
    ...rows.map(([k, val]) => `| ${k} | ${val} |`)
  ]
  if (failures.length) out.push('', ...failures.map(f => `- ❌ ${f}`))
  out.push('', `<sub>Report digest \`${doc.sha256}\`. ${doc.limitation ?? ''}</sub>`)
  return out.join('\n')
}

/** Markdown leaderboard for an aggregated Open Broker Spread Index. */
export function formatIndexMarkdown(index) {
  const out = ['# Open Broker Spread Index', '']
  const symbols = Object.keys(index.markets ?? {})
  if (!symbols.length) {
    out.push('No receipts yet. Be the first: export MT5 ticks, run `tradingrail spreads --receipt`, and open a pull request. See [README.md](README.md).')
    return out.join('\n') + '\n'
  }
  out.push(`${index.receiptCount} verified receipts across ${index.symbolCount} symbols. Ranking: ${index.rankingRule}`, '')
  for (const symbol of symbols) {
    out.push(`## ${symbol}`, '', '| # | Broker | Account | Median bps | P95 bps | Peak bps | Ticks | Dates | Receipts |', '|---|---|---|---|---|---|---|---|---|')
    index.markets[symbol].forEach((e, i) => {
      out.push(`| ${i + 1} | ${e.broker.replace(/\|/g, '/')} | ${e.accountType} | ${plain(e.medianBps)} | ${plain(e.p95Bps)} | ${plain(e.peakBps)} | ${e.tickCount.toLocaleString('en-US')} | ${e.fromDate} to ${e.toDate} | ${e.receipts} |`)
    })
    out.push('')
  }
  out.push(`<sub>Index digest \`${index.sha256}\`. Contributed receipts, not audited broker data. Your account may be quoted differently.</sub>`)
  return out.join('\n') + '\n'
}
