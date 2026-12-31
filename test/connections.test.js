import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { demoLedger } from '../lib/demo-ledger.js'
import { report } from '../lib/reports.js'
import { tradeReview, reviewCSV } from '../lib/trade-review.js'
import { cardInfo, cardLabel } from '../app/card-data.js'
import { analyze } from '../lib/workspace.js'
import { withReference } from '../edge/market.js'

const to=Date.UTC(2026,0,1)
const row={id:'0099123',symbol:'A',dir:1,open:to-120000,t:to-2000,lots:10000,net:-12,hasStop:null}
const data={currency:'USD',system:'netting',from:to-30*86400000,to,pending:2,trades:[row]}

test('only projected deals reach Checkup, without account identifiers or invented charges',async()=>{
  const result=demoLedger({...data,account:'hidden',trades:[{...row,owner:'hidden',charges:{fee:7}}]})
  assert.deepEqual(result.trades,[row])
  assert.equal(JSON.stringify(result).includes('hidden'),false)
  assert.deepEqual(result.equity,[])
  const review=analyze('journal',result,{})
  assert.equal(review.net,-12)
  const groups=tradeReview(review.rows)
  assert.equal(groups.costs[0].value,null)
  const csv=reviewCSV('timing',groups.timing[groups.initial.timing],review.rows,false,result.broker)
  assert.match(csv,/units,settled_profit_USD/)
  assert.doesNotMatch(csv,/lots/)
  assert.match(csv,/StocksTrader demo/)
  const saved=await report('journal',result)
  assert.equal(saved.source,'StocksTrader demo')
  assert.equal(saved.currency,'USD')
  assert.equal(saved.results.net,-12)
  assert.ok(!JSON.stringify(saved).includes(row.id))
  assert.match(cardLabel(cardInfo('journal',false,review,false,true)),/StocksTrader demo/)
})

test('reject malformed demo handoffs before replacing the local workspace',()=>{
  for(const changes of [{trades:[]},{currency:'<script>'},{system:'other'},{pending:-1},{trades:[row,row]},{from:to}]){
    assert.throws(()=>demoLedger({...data,...changes}))
  }
  for(const invalid of [{id:'../'},{net:NaN},{symbol:'<img>'},{lots:0},{dir:0},{hasStop:false},{t:to+1},{open:to}]){
    assert.throws(()=>demoLedger({...data,trades:[{...row,...invalid}]}))
  }
})

test('the edge only serves local page assets and never forwards credentials or query strings',async()=>{
  const seen=[]
  const assets={fetch:async request=>{
    assert.deepEqual([...request.headers],[])
    seen.push(request.url)
    return new Response('ok')
  }}
  const run=(path,method='GET')=>withReference(new Request('https://tradingrail.com'+path,{method,
    headers:{authorization:'fixture',cookie:'test'}}),assets,null,()=>assert.fail('unexpected external request'))
  assert.equal((await run('/demo/?unexpected=yes')).status,302)
  assert.equal((await run('/demo/','POST')).status,405)
  assert.equal((await run('/demo/index.html')).status,404)
  assert.equal((await run('/api/v1/accounts')).status,404)
  assert.equal((await run('/og.png?leak=1')).status,302)
  const demo=await run('/demo/'), quotes=await run('/quotes/')
  const og=await run('/og.png'), robots=await run('/robots.txt'), sitemap=await run('/sitemap.xml'), llms=await run('/llms.txt')
  assert.equal(demo.headers.get('cache-control'),'no-store')
  assert.equal(demo.headers.get('content-security-policy'),"frame-ancestors 'self'; sandbox allow-scripts")
  assert.equal(quotes.headers.get('content-security-policy'),"frame-ancestors 'none'")
  assert.equal(og.headers.get('content-type'),'image/png')
  assert.equal(robots.headers.get('content-type'),'text/plain; charset=utf-8')
  assert.equal(sitemap.headers.get('content-type'),'application/xml; charset=utf-8')
  assert.equal(llms.headers.get('content-type'),'text/plain; charset=utf-8')
  assert.deepEqual(seen,[
    'https://tradingrail.com/demo/',
    'https://tradingrail.com/quotes/',
    'https://tradingrail.com/og.png',
    'https://tradingrail.com/robots.txt',
    'https://tradingrail.com/sitemap.xml',
    'https://tradingrail.com/llms.txt'
  ])
})

test('anonymous visitors reach the quote board without credentials or a query relay',async()=>{
  const origin='https://tradingrail.com'
  const assets={fetch:async request=>{
    assert.equal(request.url,origin+'/quotes/')
    assert.deepEqual([...request.headers],[])
    return new Response('board')
  }}
  const run=path=>withReference(new Request(origin+path),assets,null,()=>assert.fail('no server feed'))
  const board=await run('/quotes/')
  assert.equal(board.status,200)
  assert.equal(await board.text(),'board')
  assert.equal(board.headers.get('set-cookie'),null)
  assert.equal((await run('/quotes?unused=yes')).headers.get('location'),origin+'/quotes/')
})

test('public pages have separate hashed scripts and the download permits no connection',async()=>{
  execFileSync(process.execPath,['online/build.js'])
  const read=file=>readFile(new URL('../dist/'+file,import.meta.url),'utf8')
  const offline=await read('TradingRail.html'), hosted=await read('public/index.html')
  assert.match(offline,/connect-src 'none'/)
  assert.doesNotMatch(offline,/frame-src|<html lang="en" data-online/)
  assert.match(hosted,/connect-src 'none'; frame-src 'self'/)
  assert.match(hosted,/property="og:image" content="https:\/\/tradingrail\.com\/og\.png"/)
  assert.match(hosted,/name="twitter:card" content="summary_large_image"/)
  const ogBytes=await readFile(new URL('../dist/public/og.png',import.meta.url))
  assert.deepEqual([...ogBytes.subarray(0,8)],[137,80,78,71,13,10,26,10])
  assert.match(await read('public/robots.txt'),/Sitemap: https:\/\/tradingrail\.com\/sitemap\.xml/)
  assert.match(await read('public/sitemap.xml'),/https:\/\/tradingrail\.com\/quotes\//)
  assert.match(await read('public/llms.txt'),/npx -y github:naimkatiman\/tradingrail mcp\b[^]*check_backtest/)
  for(const name of ['demo','quotes']){
    const page=await read('public/'+name+'/index.html')
    const blocks=[...page.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)]
    assert.equal(blocks.length,2)
    for(const [,,body] of blocks)assert.ok(page.includes("'sha256-"+createHash('sha256').update(body).digest('base64')+"'"))
    assert.doesNotMatch(page,/localStorage|sessionStorage|indexedDB|sendBeacon|<script src=/)
    if(name==='demo'){
      assert.match(page,/connect-src https:\/\/api\.stockstrader\.com\/api\/v1\/accounts /)
      assert.doesNotMatch(page,/biquote\.io|\/logout|\/orders|\/quote\b/)
    }else assert.doesNotMatch(page,/stockstrader\.com|\/demo\/|authorization:/i)
  }
})
