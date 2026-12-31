import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test('the MCP server passes its contract: every tool, known answers, actionable errors', () => {
  const script = fileURLToPath(new URL('../scripts/mcp-contract.js', import.meta.url))
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 120000 })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /All MCP contract checks passed/)
})
