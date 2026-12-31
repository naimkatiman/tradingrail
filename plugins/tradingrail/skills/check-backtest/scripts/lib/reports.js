import { analyze } from './workspace.js'
import { edgeTest, judge, asBets } from './edge.js'

export const method = 'holygrail/0.1'

const digest = value => shaText(JSON.stringify(value))

export async function shaText(value) {
  if (!globalThis.crypto?.subtle) throw Error('Report verification requires localhost or HTTPS.')
  const bytes = new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),byte => byte.toString(16).padStart(2,'0')).join('')
}

function withoutSeries({ series, ...rest }) { return rest }

function aggregate(view, r) {
  if (view === 'journal') {
    const { rows, series, ...stats } = r
    return { positions:rows.length, ...stats }
  }
  if (view === 'risk') return { observations:r.series.length, ...withoutSeries(r) }
  if (view === 'replay') return { cursor:r.cursor, open:Boolean(r.position), ...withoutSeries(r.summary) }
  return {
    skippedMessages:r.skipped, summary:withoutSeries(r.summary),
    split:{ ...r.split, train:withoutSeries(r.split.train), test:withoutSeries(r.split.test) },
    stress:r.stress, regimes:r.regimes.map(withoutSeries), sensitivity:r.sensitivity
  }
}

function reportSettings(view, controls, analysis) {
  if (view !== 'signals' && view !== 'lab') return {}
  const rule = view === 'lab' ? controls.rule ?? 'import' : 'import'
  const model = rule === 'import' ? { rule } : { rule, length:controls.length ?? 12,
    reward:controls.reward ?? 1.5, stopBps:controls.stopBps ?? 30 }
  return { ...model, fraction:controls.fraction ?? 0.3, riskPct:controls.riskPct ?? 1,
    costs:analysis.settings }
}

// Only the relevant normalized inputs contribute to the fingerprint. Source
// files and individual identifiers never appear in the exported document.
export async function report(view, data, controls = {}, practice = null) {
  const r = analyze(view,data,controls,practice)
  const config = reportSettings(view,controls,r)
  let inputs
  // The 0.1 journal digest covers the net ledger. Keep each source's original
  // property order and exclude the new on-device charge breakdown.
  if (view === 'journal') inputs = data.trades.map(({charges,...trade}) => trade)
  else if (view === 'risk') inputs = data.equity
  else if (view === 'replay') {
    // Keep 0.1 fingerprints stable. The per-row viewing boundary is UI metadata.
    const history=practice.history.map(({observedCount,risked,...row})=>row)
    inputs=[data.market,{...practice,history}]
  }
  else inputs = config.rule === 'import' ? [data.market,data.signals,data.skipped] : data.market
  const body = {
    method, view, source:data.broker?'StocksTrader demo':data.demo ? 'synthetic' : 'user supplied',
    ...(data.broker?{currency:data.broker.currency,quantity:'broker units',basis:'settled profit'}:{}),
    symbol:['journal','risk'].includes(view) ? null : data.market.symbol,
    inputSHA256:await digest(inputs), config, results:aggregate(view,r),
    limitation:'Local research only. A matching fingerprint does not establish publication time, completeness, authenticity or future performance.'
  }
  const evidence = luckTest(view,r,controls.trials)
  // Beside the digest, not inside it, so reports saved before this field still verify.
  return { ...body, sha256:await digest(body), ...(evidence ? { evidence } : {}) }
}

// Only signals carry a result in R, which the test needs. Journal rows are in account currency.
function luckTest(view, r, trials) {
  if (view !== 'signals' && view !== 'lab') return null
  return edgeTest(asBets(r.rows),{ trials:trials ?? 1 })
}

// The number of trials is a claim by whoever saved the report, so rebuild the verdict for that
// number from our own result and require every field to match.
function sameEvidence(saved, own) {
  if (!saved || !own) return false
  try { return JSON.stringify(saved) === JSON.stringify(judge(own,{ trials:saved.trials })) }
  catch { return false }
}

// Treat a submitted report strictly as data. Never apply settings found in it.
export async function checkReport(text, current) {
  if (text.length > 1024 * 1024) throw Error('Report exceeds 1 MiB.')
  let saved
  try { saved = JSON.parse(text) } catch { throw Error('Choose a TradingRail JSON report.') }
  if (saved?.method !== method || typeof saved.sha256 !== 'string') throw Error('Unrecognized report version.')
  const { sha256, evidence, beatRandom, sharpeGate, tradeSummary, ...body } = saved
  if (await digest(body) !== sha256) return { ok:false, reason:'Report contents do not match the saved digest.' }
  if (current.sha256 !== sha256) return { ok:false, reason:'Different inputs, settings or view. Load the same workspace to reproduce this report.' }
  if (evidence !== undefined && !sameEvidence(evidence,current.evidence))
    return { ok:false, reason:'The luck test in this report was changed.' }
  return { ok:true, reason:'Results match the current inputs and settings.' }
}

export function rowCSV(rows) {
  const time = t => t == null ? '' : new Date(t).toISOString()
  const lines = rows.map((r,i) => [
    i+1, time(r.t), r.dir === 1 ? 'buy' : 'sell', r.kind, time(r.ready),
    time(r.entryAt), time(r.at), r.state, r.gross, r.cost, r.net
  ].join(','))
  return ['row,published_utc,side,kind,ready_utc,entry_bucket_utc,resolved_utc,status,gross_r,cost_r,net_r',...lines].join('\n') + '\n'
}
