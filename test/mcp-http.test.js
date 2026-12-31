import test from 'node:test'
import assert from 'node:assert/strict'
import { startMcpHttpServer } from '../mcp.js'

async function withServer(options, fn) {
  const server = startMcpHttpServer({ port: 0, log: () => {}, ...options })
  await new Promise(r => server.once('listening', r))
  const url = `http://127.0.0.1:${server.address().port}/mcp`
  try { await fn(url) } finally { await new Promise(r => server.close(r)) }
}
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })

test('Streamable HTTP: initialize, list, call, notifications and batches', async () => {
  await withServer({}, async url => {
    const init = await (await post(url, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json()
    assert.equal(init.result.serverInfo.name, 'tradingrail')
    const note = await post(url, { jsonrpc: '2.0', method: 'notifications/initialized' })
    assert.equal(note.status, 202)
    const call = await (await post(url, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'audit_signals', arguments: { demo: 'XAUUSD' } } })).json()
    assert.equal(call.result.structuredContent.results.summary.n, 126)
    const batch = await (await post(url, [{ jsonrpc: '2.0', id: 3, method: 'ping' }, { jsonrpc: '2.0', id: 4, method: 'tools/list' }])).json()
    assert.equal(batch.length, 2)
    assert.equal(batch[1].result.tools.length, 7)
    assert.equal((await fetch(url)).status, 405)
    assert.equal((await post(url.replace('/mcp', '/other'), {})).status, 404)
    assert.equal((await post(url, '{nope')).status, 400)
  })
})

test('Streamable HTTP: local paths only on loopback, and other web pages are refused', async () => {
  await withServer({ allowPaths: false }, async url => {
    const r = await (await post(url, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'audit_trade_journal', arguments: { tradesPath: '/etc/passwd' } } })).json()
    assert.equal(r.result.isError, true)
    assert.match(r.result.content[0].text, /can't read "tradesPath"\. Pass the file's contents as "tradesText"/)
  })
  await withServer({}, async url => {
    const r = await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://evil.example' })
    assert.equal(r.status, 403)
    const ok = await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'http://localhost:3000' })
    assert.equal(ok.status, 200)
  })
})

test('Streamable HTTP: hostile and odd requests get an answer, never a crash', async () => {
  await withServer({}, async url => {
    let deep = 'null'
    for (let i = 0; i < 100000; i++) deep = '[' + deep + ']'
    const bomb = await post(url, `{"jsonrpc":"2.0","id":${deep},"method":"ping"}`)
    assert.equal(bomb.status, 200)
    assert.equal((await bomb.json()).error.code, -32600)
    assert.equal((await post(url, [])).status, 400)
    assert.equal((await post(url, Array.from({ length: 17 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' })))).status, 400)
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { 'content-type': 'text/plain' })).status, 415)
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { 'mcp-protocol-version': '1999-01-01' })).status, 400)
    assert.equal((await post(url, { jsonrpc: '2.0', id: 9, result: {} })).status, 202)
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 200)
  })
  await withServer({ host: '127.0.0.1', origins: ['https://app.example'] }, async url => {
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://app.example' })).status, 200)
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://other.example' })).status, 403)
  })
})
