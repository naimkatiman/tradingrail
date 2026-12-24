// Side checks for a CLI or MCP report: random entries in the same market, and the Sharpe
// gate on the unseen part. Kept beside the report digest, never inside it, so saved
// reports still verify.
import { analyze } from './workspace.js'
import { randomEntries } from './random-entries.js'
import { sharpeGate } from './sharpe-gate.js'

const scoredView = (view, data) => ['signals', 'lab'].includes(view) && data.market

export function beatRandom(view, data, controls = {}, options = {}) {
  if (!scoredView(view, data)) return null
  const r = analyze(view, data, controls)
  return randomEntries(r.rows, data.market, r.settings, options)
}

export function unseenSharpe(view, data, controls = {}, minSharpe = 1.5) {
  if (!scoredView(view, data)) return null
  const r = analyze(view, data, controls)
  return sharpeGate(r.rows, { fraction: controls.fraction ?? 0.3, minSharpe, trials: controls.trials ?? 1 })
}
