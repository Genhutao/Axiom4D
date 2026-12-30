// Verify distribution contents without a server or a browser.
import {strict as assert} from 'node:assert'
import {readFileSync,existsSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {dirname,resolve} from 'node:path'
import * as engine from '../engine/index.js'
import * as esm from '../dist/axiom4d.js'

const text=file=>readFileSync(file,'utf8')
const license=text('LICENSE').trim().replace(/\r\n/g,'\n')
for(const file of ['dist/axiom4d.js','dist/axiom4d.global.js','Axiom4D.html','examples/starter.html','examples/sandbox.html']) {
  assert.ok(text(file).replace(/\r\n/g,'\n').includes(license),'Missing license in '+file)
}
const classic=runInNewContext(text('dist/axiom4d.global.js')+'\n;Axiom4D')
const names=Object.keys(engine).sort()
const json=text('examples/cluster.stage.json')
let original
for(const mod of [engine,esm,classic]){
  assert.deepEqual(Object.keys(mod).sort(),names)
  const stage=mod.Stage4.fromJSON(json)
  for(let i=0;i<120;i++)stage.step()
  assert.equal(stage.size,24)
  const result=JSON.stringify(stage)
  if(original)assert.equal(result,original)
  else original=result
  const replay=mod.Replay4.fromJSON(text('examples/perfect-flight.replay.json'))
  assert.equal(replay.length,6480)
  stage.dispose()
}
assert.equal(text('dist/axiom4d.d.ts'),text('engine/index.d.ts'))
for(const name of ['Axiom4D.html','examples/sandbox.html','examples/starter.html']){
  const html=text(name)
  assert.ok(html.includes('<script>'))
  assert.doesNotMatch(html,/<script[^>]*src\s*=|<link[^>]*stylesheet|\bimport\(['"]|@import\s+url/i)
}
const pending=['README.md'],done=new Set()
while(pending.length) {
  const file=pending.pop()
  if(done.has(file))continue
  done.add(file)
  for(const match of text(file).matchAll(/\]\((\.\.?\/[^)]+)\)/g)){
    const path=resolve(dirname(file),match[1].split('#')[0])
    assert.ok(existsSync(path),'Broken reference '+file+' -> '+match[1])
    if(path.endsWith('.md'))pending.push(path)
  }
}
console.log('Verified '+names.length+' exports, ES modules and classic bundle, '+done.size+' Markdown files, 3 offline pages and sample assets')
