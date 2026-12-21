// A minimal Chrome DevTools Protocol client for browser checks in CI. It uses
// Node's built-in WebSocket and fetch, so nothing is installed.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const wait = ms => new Promise(r => setTimeout(r, ms))

export async function launch({ chrome, width = 1440, height = 960, port = 9333 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tr-chrome-'))
  const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--no-first-run', '--hide-scrollbars',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' })
  let targets
  for (let i = 0; i < 100 && !targets; i++) {
    await wait(100)
    targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => null)
  }
  const page = targets?.find(t => t.type === 'page')
  if (!page) throw Error('Chrome did not start')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map(), listeners = []
  ws.onmessage = e => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      msg.error ? reject(Error(msg.error.message)) : resolve(msg.result)
    } else for (const fn of listeners) fn(msg)
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
  const errors = []
  listeners.push(m => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '))
  })
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const goto = async url => { await send('Page.navigate', { url }); await wait(2500) }
  const reload = async () => { await send('Page.reload', {}); await wait(2500) }
  const until = async (expression, ms = 8000) => {
    for (let t = 0; t < ms; t += 100) { if (await evaluate(expression)) return true; await wait(100) }
    throw Error('Timed out waiting for ' + expression)
  }
  const shot = async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')
  const close = () => { ws.close(); proc.kill() }
  return { send, evaluate, goto, reload, until, shot, close, errors, wait }
}
