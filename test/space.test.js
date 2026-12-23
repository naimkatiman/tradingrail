import test from 'node:test'
import assert from 'node:assert/strict'
import { projector, box, TURN_LIMIT } from '../app/space.js'

const near=(a,b,note)=>assert.ok(Math.abs(a-b)<1e-9,note+': '+a+' != '+b)

test('equal values keep equal heights at every depth and every turn, so a height can be compared',()=>{
  for(const size of [{width:900,height:420},{width:340,height:330}])for(const turn of [-TURN_LIMIT,-26,0,30,TURN_LIMIT]){
    const {at,unit}=projector({...size,turn})
    for(const [x,z] of [[0,0],[1,0],[.4,.7],[1,1]])near(at(x,0,z)[1]-at(x,1,z)[1],unit,turn+' at '+x+','+z)
    // The whole box stays on the canvas.
    for(const x of [0,1])for(const y of [0,1])for(const z of [0,1]){
      const p=at(x,y,z)
      assert.ok(p[0]>=0&&p[0]<=size.width&&p[1]>=0&&p[1]<=size.height,turn+': '+p)
    }
  }
})

test('depth names never print over one another, and the selected one always stays',()=>{
  const z=Array.from({length:7},(_,k)=>[1-k/6,'d'+k,k===4])
  for(const width of [340,900])for(const turn of [-45,-26,-5,0,20,45]){
    const view=projector({width,height:360,turn}),svg=box(view,{z})
    const seen=[...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*>(d\d)</g)].map(m=>[+m[1],+m[2],m[3]])
    assert.ok(seen.some(t=>t[2]==='d4'),width+' '+turn+' keeps the selection')
    for(const a of seen)for(const b of seen)if(a!==b)assert.ok(Math.abs(a[1]-b[1])>=15.9||Math.abs(a[0]-b[0])>=55.9,width+' '+turn+' '+a[2]+' '+b[2])
  }
})
