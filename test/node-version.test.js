import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url))

test('an old Node stops with a sentence naming the version needed', () => {
  const fake = `Object.defineProperty(process.versions, 'node', { value: '18.20.4' }); await import(${JSON.stringify(new URL('../bin/tradingrail.js', import.meta.url).href)})`
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', fake, 'audit', '--demo', 'XAUUSD'], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /TradingRail needs Node\.js 22\.13 or newer\. This is Node\.js 18\.20\.4\./)
  assert.equal(spawnSync(process.execPath, [cli, '--version'], { encoding: 'utf8' }).status, 0)
})
