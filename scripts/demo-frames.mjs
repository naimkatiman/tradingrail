// Captures frames for the README demo: the synthetic examples of each view, and
// the doubled-cost test on SignalProof. Run with the local server on :4173.
// node scripts/demo-frames.mjs <chrome> <outdir>
import { writeFileSync, mkdirSync } from 'node:fs'
import { launch } from './cdp.mjs'

const [chrome, out = 'frames'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const b = await launch({ chrome, width: 1280, height: 800, port: 9555 })
let n = 0
const grab = async (count, gap = 120) => {
  for (let i = 0; i < count; i++) {
    writeFileSync(`${out}/f${String(n++).padStart(4, '0')}.png`, await b.shot())
    await b.wait(gap)
  }
}
const go = async view => {
  await b.evaluate(`location.hash='#${view}'`)
  await b.wait(1800)
}
try {
  await b.goto('http://127.0.0.1:4173/#signals')
  await b.until(`Boolean(document.querySelector('#topbar'))`, 15000)
  await b.wait(1500)
  await grab(18)
  // Double spread and slippage where the control is on screen.
  const stressed = await b.evaluate(`(()=>{const x=document.querySelector('[data-action="stress-costs"]');if(!x||x.disabled)return false;x.click();return true})()`)
  console.log('stress-costs clicked:', stressed)
  await grab(22)
  for (const view of ['journal', 'lab', 'market']) {
    await go(view)
    await grab(18)
  }
  console.log('frames', n, 'errors', JSON.stringify(b.errors))
} finally { b.close() }
