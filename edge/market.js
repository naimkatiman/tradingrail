import { parseRates } from '../lib/reference.js'

const source='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'
const marker=/<template id="ecb-fixings" data-mode="snapshot">([\s\S]+?)<\/template>/
const staticAssets={
  '/og.png':'image/png',
  '/robots.txt':'text/plain; charset=utf-8',
  '/sitemap.xml':'application/xml; charset=utf-8',
  '/llms.txt':'text/plain; charset=utf-8'
}

async function load(cache,key,requestFeed,state) {
  try {
    const hit=await cache.match(key)
    if(hit) {
      const rows=parseRates(await hit.text())
      state.result='cache'
      return rows
    }
  } catch {}
  state.result='network'
  const response=await requestFeed(source,{signal:AbortSignal.timeout(5500),redirect:'manual',headers:{Accept:'application/xml, text/xml'}})
  state.result='http-'+response.status
  if(!response.ok)throw Error('Reference source unavailable')
  const xml=await response.text()
  state.result='invalid-format'
  const rows=parseRates(xml)
  state.result='updated'
  try {
    await cache.put(key,new Response(xml,{headers:{'Cache-Control':'public, max-age=3600'}}))
  } catch {}
  return rows
}

// No client query, header, credential or uploaded file is sent to the ECB.
export async function withReference(request,assets,cache,requestFeed) {
  const url=new URL(request.url)
  if(!['HEAD','GET'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
  if(url.pathname!=='/'){
    if(Object.hasOwn(staticAssets,url.pathname)){
      if(url.search)return Response.redirect(url.origin+url.pathname,302)
      const asset=await assets.fetch(new Request(url.origin+url.pathname))
      if(!asset.ok)return new Response(null,{status:503})
      const headers=new Headers({
        'Content-Type':staticAssets[url.pathname],
        'Cache-Control':'public, max-age=3600',
        'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer',
        'X-Frame-Options':'DENY'
      })
      return new Response(request.method==='HEAD'?null:asset.body,{headers})
    }
    const guide=url.pathname.match(/^\/guides(\/[a-z0-9-]{1,60})?(\/)?$/)
    if(guide){
      const path='/guides'+(guide[1]??'')+'/'
      if(!guide[2]||url.search)return Response.redirect(url.origin+path,301)
      const asset=await assets.fetch(new Request(url.origin+path))
      if(!asset.ok)return new Response(null,{status:asset.status===404?404:503})
      const headers=new Headers({
        'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=3600',
        'Content-Security-Policy':"frame-ancestors 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'
      })
      return new Response(request.method==='HEAD'?null:asset.body,{headers})
    }
    const match=url.pathname.match(/^\/(demo|quotes)(\/)?$/)
    if(!match)return new Response(null,{status:404})
    const path='/'+match[1]+'/'
    if(!match[2]||url.search)return Response.redirect(url.origin+path,302)
    const asset=await assets.fetch(new Request(url.origin+path))
    if(!asset.ok)return new Response(null,{status:503})
    const demo=match[1]==='demo'
    const headers=new Headers({
      'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':demo?"frame-ancestors 'self'; sandbox allow-scripts":"frame-ancestors 'none'",
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'X-Frame-Options':demo?'SAMEORIGIN':'DENY',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()'
    })
    return new Response(request.method==='HEAD'?null:asset.body,{headers})
  }
  const key=new Request(url.origin+'/.ecb/reference-v1')
  const asset=await assets.fetch(new Request(url.origin+'/'))
  if(!asset.ok)return asset
  const original=await asset.text()
  const match=original.match(marker)
  if(!match)throw Error('Missing reference snapshot')
  const stored=JSON.parse(match[1])
  let html=original, last=stored.at(-1)[0], mode='snapshot'
  const state={result:'unavailable'}
  try {
    const rows=await load(cache,key,requestFeed,state)
    if(rows.at(-1)[0]>=last) {
      last=rows.at(-1)[0]
      mode='feed'
      html=original.replace(marker,'<template id="ecb-fixings" data-mode="feed">'+JSON.stringify(rows)+'</template>')
    } else state.result='older-source'
  } catch (err) {
    if(err?.name==='TimeoutError'||err?.name==='AbortError')state.result='timeout'
    // The dated embedded snapshot remains usable during upstream outages.
  }
  const headers=new Headers(asset.headers)
  for(const h of ['etag','last-modified','content-encoding','content-length','accept-ranges'])headers.delete(h)
  headers.delete('CF-Cache-Status')
  headers.set('Cache-Control','no-store')
  headers.set('X-TradingRail-Refresh',state.result)
  headers.set('X-TradingRail-Reference',mode+' '+last)
  headers.set('X-Content-Type-Options','nosniff')
  headers.set('Referrer-Policy','no-referrer')
  headers.set('X-Frame-Options','DENY')
  return new Response(request.method==='HEAD'?null:html,{headers})
}

export default {
  fetch(request,env){
    const edgeCaches=/** @type {CacheStorage & {default:Cache}} */ (caches)
    return withReference(request,env.ASSETS,edgeCaches.default,(url,init)=>fetch(url,init))
  }
}
