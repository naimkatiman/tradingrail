// Run the random-entries comparison for a CLI or MCP report. Kept beside the report
// digest, never inside it, so saved reports still verify.
import { analyze } from './workspace.js'
import { randomEntries } from './random-entries.js'

export function beatRandom(view, data, controls = {}, options = {}) {
  if (!['signals', 'lab'].includes(view) || !data.market) return null
  const r = analyze(view, data, controls)
  return randomEntries(r.rows, data.market, r.settings, options)
}
