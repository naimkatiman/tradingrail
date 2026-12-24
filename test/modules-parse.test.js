import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

// Some view modules never load under node:test, so a duplicate declaration in
// one only showed as a blank view in the browser. Parsing them catches that
// class before a build. One process each, so the list stays short.
const unloaded=['landscape.js','space.js','signals-space.js','reference-market.js']
test('the view modules no other test loads parse',()=>{
  const bad=[]
  for(const name of unloaded){
    const run=spawnSync(process.execPath,['--check',new URL('../app/'+name,import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{encoding:'utf8'})
    if(run.status!==0)bad.push(name+': '+(run.stderr.split('\n').find(l=>/Error/.test(l))||run.stderr.slice(0,120)))
  }
  assert.deepEqual(bad,[])
})
