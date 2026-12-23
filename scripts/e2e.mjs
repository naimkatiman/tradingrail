// Browser checks for flows that unit tests cannot reach. Run with the local
// server on 127.0.0.1:4173: node scripts/e2e.mjs <chrome> <outdir>
import { writeFileSync, mkdirSync } from 'node:fs'
import { launch } from './cdp.mjs'
import { template } from '../lib/examples.js'

const [chrome, out = 'shots'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const url = 'http://127.0.0.1:4173/'
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' · ' + detail : '')) }

// The dataset chip (its name, Synthetic or Local files) stands in the view heading.
const heading = `document.querySelector('#heading')?.innerText ?? ''`
// Opens the import form, attaches the trades template and submits it.
const importTrades = remember => `(async () => {
  document.querySelector('[data-action="import"]').click()
  await new Promise(r => setTimeout(r, 400))
  const form = document.getElementById('import-form')
  form.querySelector('#use-case').value = 'journal'
  form.querySelector('#use-case').dispatchEvent(new Event('change', { bubbles: true }))
  const dt = new DataTransfer()
  dt.items.add(new File([${JSON.stringify(template('trades'))}], 'my-trades.csv', { type: 'text/csv' }))
  const input = document.getElementById('file-trades')
  input.files = dt.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
  form.elements.remember.checked = ${remember}
  await new Promise(r => setTimeout(r, 200))
  const toast = document.getElementById('toast')
  toast.textContent = ''
  form.requestSubmit()
  for (let i = 0; i < 80 && !/loaded/.test(toast.textContent); i++) await new Promise(r => setTimeout(r, 100))
  return toast.textContent
})()`

for (const [width, height, tag] of [[1440, 960, 'desk'], [390, 844, 'phone']]) {
  const b = await launch({ chrome, width, height, port: 9333 + width })
  try {
    const ready = () => b.until(`document.readyState === 'complete' && Boolean(document.querySelector('#topbar [data-action="import"]'))`, 15000)
    await b.goto(url)
    await ready()
    // The daily P&L calendar sits under the Checkup on the synthetic account.
    await b.evaluate(`location.hash='#journal'`)
    await b.wait(2500)
    const cells = await b.evaluate(`(()=>{const c=document.querySelector('.calendar');if(!c)return -1;c.scrollIntoView({block:'start'});return c.querySelectorAll('.cal-day b').length})()`)
    check(`${tag}: daily P&L calendar shows traded days`, cells > 0, String(cells))
    await b.wait(600)
    writeFileSync(`${out}/e2e-${tag}-calendar.png`, await b.shot())
    await b.evaluate(`window.scrollTo(0,0)`)
    const toastOn = await b.evaluate(importTrades(true))
    check(`${tag}: import with remember`, /Remembered on this device/.test(toastOn), toastOn)
    const firstBar = await b.evaluate(heading)
    await b.reload()
    await ready()
    await b.until(`/Local files/.test(${heading})`)
    const afterReload = await b.evaluate(heading)
    const reopened = await b.evaluate(`document.getElementById('toast').textContent`)
    check(`${tag}: reload reopens the files`, /Reopened your files/.test(reopened), reopened + ' · ' + afterReload.replace(/\s+/g, ' ').slice(0, 80))
    check(`${tag}: same view after reload`, afterReload === firstBar)
    writeFileSync(`${out}/e2e-${tag}-reopened.png`, await b.shot())
    // Clear data forgets the files.
    await b.evaluate(`(async()=>{document.querySelector('button[data-action="clear"]').click();await new Promise(r=>setTimeout(r,400));document.querySelector('[data-action="confirm-clear"]').click();await new Promise(r=>setTimeout(r,800))})()`)
    await b.reload()
    await ready()
    await b.wait(1200)
    check(`${tag}: clear data forgets the files`, /Synthetic/.test(await b.evaluate(heading)))
    // Importing without remember stores nothing.
    await b.evaluate(importTrades(false))
    await b.reload()
    await ready()
    await b.wait(1200)
    check(`${tag}: unticked import is not kept`, /Synthetic/.test(await b.evaluate(heading)))
    // The Lab map leaves with a switch to 3D and comes back whole.
    await b.evaluate(`location.hash='#lab'`)
    await b.wait(900)
    const switched = await b.evaluate(`(async()=>{const wait=()=>new Promise(r=>setTimeout(r,400));document.querySelector('[data-volume]').click();await wait();const space=Boolean(document.querySelector('#lab-probe'));document.querySelector('[data-flat]').click();await wait();return space+' '+document.querySelector('.lab-block')?.textContent})()`)
    check(`${tag}: Lab switches to 3D and back`, /^true 1\.2( bps)?$/.test(switched), switched)
    check(`${tag}: no page errors`, b.errors.length === 0, b.errors.join(' | ').slice(0, 300))
  } catch (err) {
    check(`${tag}: run`, false, err.message)
    writeFileSync(`${out}/e2e-${tag}-failure.png`, await b.shot().catch(() => Buffer.alloc(0)))
  } finally { b.close() }
}
writeFileSync(`${out}/e2e.json`, JSON.stringify(results, null, 2))
if (results.some(r => !r.ok)) process.exit(1)
