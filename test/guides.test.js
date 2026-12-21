import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { guides } from '../online/guides.js'
import { withReference } from '../edge/market.js'

test('each guide is a static page with no script, a hashed style and links into the app', async () => {
  execFileSync(process.execPath, ['online/build.js'])
  const read = file => readFile(new URL('../dist/public/' + file, import.meta.url), 'utf8')
  const index = await read('guides/index.html')
  for (const g of guides) {
    const html = await read('guides/' + g.slug + '/index.html')
    assert.doesNotMatch(html, /<script|\son[a-z]+=|javascript:|<iframe|<form/i)
    assert.match(html, new RegExp('<link rel="canonical" href="https://tradingrail.com/guides/' + g.slug + '/">'))
    const css = html.match(/<style>([\s\S]+?)<\/style>/)[1]
    assert.ok(html.includes("style-src 'sha256-" + createHash('sha256').update(css).digest('base64') + "'"))
    assert.match(html, /default-src 'none'/)
    assert.ok(html.includes('href="' + g.cta[0] + '"'))
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^https:\/\/(tradingrail\.com\/|github\.com\/naimkatiman\/tradingrail$)/, href)
    assert.ok(index.includes('/guides/' + g.slug + '/'))
  }
  const sitemap = await read('sitemap.xml')
  for (const g of guides) assert.ok(sitemap.includes('https://tradingrail.com/guides/' + g.slug + '/'))
  assert.match(await read('llms.txt'), /## Guides/)
})

test('the edge serves guides with strict headers and no query relay', async () => {
  const seen = []
  const assets = { fetch: async request => {
    assert.deepEqual([...request.headers], [])
    seen.push(new URL(request.url).pathname)
    return new URL(request.url).pathname === '/guides/missing/' ? new Response(null, { status: 404 }) : new Response('guide')
  } }
  const run = (path, method = 'GET') => withReference(new Request('https://tradingrail.com' + path, { method, headers: { cookie: 'x' } }), assets, null, () => assert.fail('no feed'))
  const page = await run('/guides/mt5-trade-journal/')
  assert.equal(page.status, 200)
  assert.equal(await page.text(), 'guide')
  assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.equal(page.headers.get('set-cookie'), null)
  assert.equal((await run('/guides/')).status, 200)
  assert.equal((await run('/guides')).headers.get('location'), 'https://tradingrail.com/guides/')
  assert.equal((await run('/guides/mt5-trade-journal?ref=x')).headers.get('location'), 'https://tradingrail.com/guides/mt5-trade-journal/')
  assert.equal((await run('/guides/missing/')).status, 404)
  assert.equal((await run('/guides/../index.html')).status, 404)
  assert.equal((await run('/guides/Upper/')).status, 404)
  assert.equal((await run('/guides/mt5-trade-journal/', 'POST')).status, 405)
  assert.equal(await (await run('/guides/mt5-trade-journal/', 'HEAD')).text(), '')
  assert.deepEqual(seen, ['/guides/mt5-trade-journal/', '/guides/', '/guides/missing/', '/guides/mt5-trade-journal/'])
})
