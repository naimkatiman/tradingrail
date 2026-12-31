#!/usr/bin/env node
// Start the MCP server as a client would and call every tool, with good and bad input, checking
// the answers against known results. Used in CI and on the packed npm file before publishing.
//
//   node scripts/mcp-contract.js                      # this checkout
//   node scripts/mcp-contract.js npx --no-install tradingrail mcp
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const cmd = process.argv.length > 2 ? process.argv.slice(2) : [process.execPath, fileURLToPath(new URL('../bin/tradingrail.js', import.meta.url)), 'mcp']
const child = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'inherit'] })
const waiting = new Map()
createInterface({ input: child.stdout }).on('line', line => {
  const msg = JSON.parse(line)
  waiting.get(msg.id)?.(msg)
  waiting.delete(msg.id)
})
let id = 0
const send = (method, params) => new Promise((resolve, reject) => {
  const n = ++id
  const timer = setTimeout(() => reject(Error(`No answer to ${method} within 60 s`)), 60000)
  waiting.set(n, m => { clearTimeout(timer); resolve(m) })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n')
})
const call = (name, args) => send('tools/call', { name, arguments: args }).then(m => m.result)

const failures = []
const check = (label, ok, detail = '') => { if (!ok) failures.push(label + (detail ? ': ' + detail : '')); console.log((ok ? 'ok   ' : 'FAIL ') + label) }
const near = (a, b, tol = 0.005) => Number.isFinite(a) && Math.abs(a - b) <= tol

const init = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'contract', version: '1' } })
check('initialize names the server', init.result?.serverInfo?.name === 'tradingrail')
check('initialize says which tool fits which data', /check_backtest/.test(init.result?.instructions ?? ''))
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
const { tools } = (await send('tools/list', {})).result
check('five job-named tools, each read-only and starting "Use this when"', tools.length === 5 && tools.every(t => t.annotations?.readOnlyHint && t.title && /^Use this when/.test(t.description)))
const short = async (label, name, args) => {
  const r = await call(name, args)
  const size = Buffer.byteLength(r.content?.[0]?.text ?? '')
  check(`${label}: answer first, under 4 KB (${size} bytes)`, !r.isError && size < 4096 && ['verdict', 'summary'].every(k => k in (r.structuredContent ?? {})), r.content?.[0]?.text?.slice(0, 200))
  return r.structuredContent
}
const b = await short('check_backtest demo', 'check_backtest', { demo: 'XAUUSD' })
check('check_backtest demo: 128 trades, +609.44, synthetic, not proven', b?.numbers?.trades === 128 && b.numbers.net === 609.44 && b.synthetic === true && b.verdict === 'not proven')
const sg = await short('check_signals demo', 'check_signals', { demo: 'XAUUSD' })
check('check_signals demo: +44.75R, not proven while the unseen Sharpe has too little data', sg?.verdict === 'not proven' && sg.numbers.net_r === 44.75 && /too short for the Sharpe check/.test(sg.summary))
const gatedShort = await call('check_signals', { demo: 'XAUUSD', failIfNetLte: 50 })
check('check_signals: a failed gate leads the summary', gatedShort.structuredContent?.verdict === 'fails' && /^Failed the gate you set/.test(gatedShort.structuredContent.summary))
const tiny = await call('check_backtest', { tradesText: 'id,open_time,close_time,symbol,side,lots,net\n1,2026-01-01 10:00,2026-01-02 10:00,XAUUSD,BUY,1,50\n2,2026-01-03 10:00,2026-01-04 10:00,XAUUSD,BUY,1,40\n' })
check('check_backtest on 2 trades says too few to judge', tiny.structuredContent?.verdict === 'too few to judge', tiny.content?.[0]?.text?.slice(0, 200))
const sh = await short('check_sharpe', 'check_sharpe', { sharpe: 1.8, years: 3, trials: 40 })
check('check_sharpe: 1.8 over 3 years after 40 tries could be luck', sh?.verdict === 'could be luck' && sh.numbers.returns === 756)
const sh2 = await call('check_sharpe', { sharpe: 2.5, years: 5 })
check('check_sharpe: 2.5 over 5 years, one try, clears luck', sh2.structuredContent?.verdict === 'clears luck')
const sh3 = await call('check_sharpe', { sharpe: -0.4, years: 2 })
check('check_sharpe: a negative Sharpe shows no edge', sh3.structuredContent?.verdict === 'no edge')
const noCost = await call('check_signals', { pricesText: 'x', signalsText: 'y' })
check('bad data in check_signals is an error, not a crash', noCost.isError === true)

// Known answers on the synthetic demo data. These numbers are pinned in the README too.
const signals = await call('audit_signals', { demo: 'XAUUSD' }) // old name: still answers with the full report
const s = signals.structuredContent?.results?.summary
check('audit_signals demo: 126 signals, +44.75R net', !signals.isError && s?.n === 126 && near(s.net, 44.75), JSON.stringify(s && { n: s.n, net: s.net }))
check('audit_signals demo: luck test proven, beats random', signals.structuredContent?.evidence?.status === 'proven' && signals.structuredContent?.beatRandom?.status === 'beats')
const gated = await call('audit_signals', { demo: 'XAUUSD', failIfNetLte: 50 })
check('audit_signals gate fails above the net', gated.structuredContent?.gatePassed === false)
const stress = await call('stress_test_strategy', { demo: 'BTCUSDT', rule: 'breakout' })
check('stress_test_strategy demo answers', !stress.isError && stress.structuredContent?.view === 'lab')
const journal = await call('check_backtest', { demo: 'XAUUSD', detail: true })
check('check_backtest detail carries the full report', !journal.isError && journal.structuredContent?.report?.tradeSummary?.trades === 128 && near(journal.structuredContent.report.tradeSummary.net, 609.44))
const tv = 'Trade #,Type,Date/Time,Signal,Price USD,Contracts,Profit USD\n' + Array.from({ length: 12 }, (_, i) => {
  const d = String(i + 1).padStart(2, '0')
  return `${i + 1},Entry long,2025-01-${d} 10:00,L,100,1,0\n${i + 1},Exit long,2025-01-${d} 15:00,X,101,1,${i % 3 ? 4 : -3}`
}).join('\n') + '\n'
const list = await call('check_backtest', { tradesText: tv, symbol: 'SPY' })
check('check_backtest reads a TradingView list', !list.isError && list.structuredContent?.numbers?.trades === 12 && near(list.structuredContent.numbers.net, 8 * 4 - 4 * 3))
const ticks = 'time,symbol,bid,ask\n' + Array.from({ length: 50 }, (_, i) => `2026-01-05T${String(Math.floor(i / 10)).padStart(2, '0')}:${String((i % 10) * 5).padStart(2, '0')}:00Z,EURUSD,1.1000,1.1002`).join('\n') + '\n'
const spreads = await call('measure_broker_spreads', { ticksText: ticks })
check('measure_broker_spreads: a 0.0002 spread over 50 ticks', !spreads.isError && spreads.structuredContent?.count === 50 && near(spreads.structuredContent.median, 0.0002, 1e-9))
const full = 'id,time,symbol,side,entry,stop,target\nA,2026-01-05T10:00:00Z,XAUUSD,BUY,2600,2590,2620\nB,2026-01-05T12:00:00Z,XAUUSD,BUY,2610,2600,2630\n'
const peek = await call('check_lookahead', { fullText: full, cutText: full.replace('2610,2600', '2611,2600'), cutAt: '2026-01-05T13:00:00Z' })
check('check_lookahead finds the changed signal, verdict first', peek.structuredContent?.verdict === 'peeks' && peek.structuredContent?.changed?.length === 1 && Object.keys(peek.structuredContent)[0] === 'verdict')
const tg = JSON.stringify({ messages: [{ id: 1, type: 'message', date_unixtime: '1767600000', text: 'BUY XAUUSD @ 2600 SL 2590 TP 2620' }] })
const extract = await call('extract_telegram_signals', { text: tg })
check('extract_telegram_signals reads one signal', !extract.isError && /XAUUSD/.test(JSON.stringify(extract.structuredContent)))
for (const [label, record, demo] of [['audit_signals', signals.structuredContent, 'XAUUSD'], ['stress_test_strategy', stress.structuredContent, 'BTCUSDT'], ['check_backtest', journal.structuredContent.report, 'XAUUSD']]) {
  const verify = await call('verify_public_record', { kind: 'report', demo, record })
  check(`verify_public_record accepts the report ${label} gave`, verify.structuredContent?.ok === true, verify.structuredContent?.reason)
}
const tampered = structuredClone(signals.structuredContent)
tampered.results.summary.net = 99
const caught = await call('verify_public_record', { kind: 'report', demo: 'XAUUSD', record: tampered })
check('verify_public_record catches a changed result', caught.structuredContent?.ok === false)

// Bad input gets an error an agent can act on, never a crash.
const unknown = await call('check_signals', { demo: 'XAUUSD', spreadBps: 2 })
check('unknown argument is named, with a suggestion', unknown.isError && /Unknown argument "spreadBps"\. Did you mean "spread"\?/.test(unknown.content[0].text), unknown.content?.[0]?.text)
const typed = await call('check_signals', { demo: 'XAUUSD', spread: '2' })
check('a number sent as text is explained', typed.isError && /"spread" must be a number, not string\. Send 2 without quotes/.test(typed.content[0].text))
const enumed = await call('check_signals', { demo: 'EURUSD' })
check('an unknown demo lists the choices', enumed.isError && /"XAUUSD", "BTCUSDT"/.test(enumed.content[0].text))
const missing = await call('check_backtest', { tradesPath: '/no/such/trades.csv' })
check('a missing file says what to do', missing.isError && /No file at "\/no\/such\/trades\.csv"\..*"tradesText"/.test(missing.content[0].text), missing.content?.[0]?.text)
const required = await call('check_lookahead', { fullText: full, cutText: full })
check('a missing required argument is named', required.isError && /Missing required argument "cutAt"/.test(required.content[0].text))
const junk = await call('check_backtest', { tradesText: 'hello' })
check('unreadable data is an error, not a crash', junk.isError && junk.content[0].text.length > 10)
const unknownTool = await send('tools/call', { name: 'nope', arguments: {} })
check('an unknown tool lists the tools', unknownTool.error?.code === -32602 && /check_backtest/.test(unknownTool.error.message))

child.stdin.end()
if (failures.length) { console.error(`\n${failures.length} failed`); process.exit(1) }
console.log(`\nAll MCP contract checks passed (${id} requests).`)
