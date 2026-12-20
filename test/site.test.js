import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

test('portable build embeds the same modules and license with no external connection', async()=>{
  execFileSync(process.execPath,['offline.js'])
  const html=await readFile('dist/TradingRail.html','utf8')
  assert.match(html,/connect-src 'none'/)
  assert.match(html,/MIT License/)
  assert.doesNotMatch(html,/(src|href)="(\.\/|https?:)/)
  const blocks=[...html.matchAll(/<script type="(importmap|module)">([^<]+)<\/script>/g)]
  assert.equal(blocks.length,2)
  for(const [, ,text] of blocks) {
    const hash=createHash('sha256').update(text).digest('base64')
    assert.ok(html.includes("'sha256-"+hash+"'"))
  }
  const {imports}=JSON.parse(blocks[0][2])
  assert.ok(imports['hg/app/main.js'])
  for (const [name,url] of Object.entries(imports)) {
    assert.match(name,/^hg\/(lib|app)\/[a-z-]+\.js$/)
    const body=Buffer.from(String(url).split(',')[1],'base64').toString('utf8')
    for (const [,ref] of body.matchAll(/^import .* from '([^']+)'/gm)) assert.ok(imports[ref],ref)
    assert.doesNotMatch(body,/src="\.\/|href="\.\/|\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage/)
    // Only the opt-in memory module may use on-device storage, and only IndexedDB.
    if (name!=='hg/app/memory.js') assert.doesNotMatch(body,/indexedDB/,name)
  }
  const main=await readFile('index.html','utf8')
  assert.match(main,/connect-src 'none'/)
  assert.ok((await readdir('app')).filter(s=>s.endsWith('.js')).every(s=>imports['hg/app/'+s]))
})
