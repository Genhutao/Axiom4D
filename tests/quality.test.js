import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ResolutionPolicy} from '../app/quality.js'

test('persistent load reduces resolution, brief stalls do not, idle restores native resolution',()=>{
  const q=new ResolutionPolicy()
  for(let i=0;i<600;i++)q.sample(i%50?.016:.17,true)
  assert.equal(q.ratio,1)
  for(let i=0;i<140;i++)q.sample(.05,true)
  assert.equal(q.ratio,.6)
  for(let i=0;i<240;i++)q.sample(.016,true)
  assert.equal(q.ratio,.6)
  for(let i=0;i<240;i++)q.sample(.016,true)
  assert.equal(q.ratio,.72)
  assert.ok(q.sample(.1,false))
  assert.equal(q.ratio,1)
  assert.equal(q.sample(.1,false),false)
})
test('fixed-resolution mode and invalid frame samples leave the resolution unchanged',()=>{
  const q=new ResolutionPolicy(false)
  for(let i=0;i<640;i++)q.sample(.1,true)
  assert.equal(q.ratio,1)
  const d=new ResolutionPolicy()
  for(const seconds of [0,-1,NaN,Infinity,1])assert.equal(d.sample(seconds,true),false)
})
