// Deterministic, bounded-load stress test for long-running clients.
// Runs continuous collision events at 10 batches/s and repeatedly validates
// a complete stage save/restore with both render paths. No files are read
// beyond the engine sources. Diagnostics go under artifacts/.
import {strict as assert} from 'node:assert'
import {mkdirSync,writeFileSync,appendFileSync,readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Camera4, Stage4, World4, Random, Renderer4, SolidRenderer4, rotation4} from '../engine/index.js'

const started=Date.now(),arg=process.argv[2]||'60',until=Number.isFinite(+arg)?started+1e3*(+arg):Date.parse(arg)
if(!(until>started))throw Error('Expected end time or seconds')
mkdirSync('artifacts',{recursive:true})
const path='artifacts/endurance-'+new Date(started).toISOString().replace(/[:.]/g,'-')
const digests={}
for(const f of readdirSync('engine',{recursive:true}).sort())if(f.endsWith('.js')){
  digests[f]=createHash('sha256').update(readFileSync('engine/'+f)).digest('hex')
}
writeFileSync(path+'-sources.json',JSON.stringify(digests,null,2))
const rand=new Random(914287)
const world=new World4()
world.add({shape:'box',halfExtents:[23,23,23,.015],mass:0,restitution:1})
const shots=[]
for(let i=0;i<256;i++){
  const body=world.add({shape:i%5===0?'obb':(i%3===0?'box':'sphere'),halfExtents:[.07,.07,.07,.07],
    radius:.07,ccd:true,group:2,mask:1,restitution:1})
  shots.push(body)
}
function salvo(round) {
  for(let i=0;i<shots.length;i++){
    const b=shots[i]
    b.teleport([i%16-8,(i>>4)-8,0,round%2?-2:-.2-rand.next()*2.4])
    b.velocity.set([0,0,0,400])
    if(b.shape==='obb')b.setOrientation(rotation4([.5,.1,round*.009,.35,i*.013,.04]))
  }
  world.step(1/120)
  assert.equal(world.contacts.length,shots.length)
  assert.equal(world.stats.ccdOverflows,0)
  for(const b of shots){
    assert.ok(b.velocity[3]<0&&b.position[3]<-.05)
    assert.ok(b.position.every(Number.isFinite))
  }
}

let scene=new Stage4({camera:{yaw:.4,pitch:-.4},objects:[
  {id:'A',mesh:'cell120',scale:1.1,spin:[.3,.2,.4,.9,.6,.45]},
  {id:'B',mesh:'cell600',position:[1,0,0,0],spin:[-.3,.39,.14,.3,.21,.95]},
  {id:'C',mesh:'tesseract',scale:.3,body:{shape:'obb',velocity:[.2,.13,.11,.35],restitution:1},spin:[.1,.2,.3,.4,.2,.1]}
]})
for(let axis=0;axis<4;axis++)for(const sign of [-1,1]){
  const position=[0,0,0,0],halfExtents=[4,4,4,4]
  position[axis]=sign*2;halfExtents[axis]=.1
  scene.add({id:'wall'+axis+sign,mesh:'box4',halfExtents,position,visible:false,body:{mass:0,restitution:1}})
}
const ctx={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(image){this.pixels=image.data}}
const solid=new SolidRenderer4({width:240,height:144,getContext:()=>ctx},{backend:'canvas'})
let primitives=0
const driver={name:'verify',calls:0,begin(){},flush(){},
  triangle(a,b,c,d,e,f){if(!Number.isFinite(a+b+c+d+e+f))throw Error('Invalid face');primitives++},
  line(a,b,c,d){if(!Number.isFinite(a+b+c+d))throw Error('Invalid stroke');primitives++}}
const wire=new Renderer4({width:640,height:360},{backend:driver})
let batches=0,restores=0,lastLog=0,firstHeap=0,peakHeap=0,activeMs=0
function checkStage(round){
  for(let i=0;i<12;i++)scene.step()
  const p=scene.get('C').body.position
  for(const x of p)assert.ok(Math.abs(x)<2.01)
  scene.camera.view=rotation4([.3,.42,.5,.21,.11,.0008*round])
  solid.slice=.23*Math.sin(round*.023)
  scene.render(wire)
  scene.render(solid)
  assert.ok(ctx.pixels.some(x=>x!==0))
  if(round%60===0) {
    const json=JSON.stringify(scene),restored=Stage4.fromJSON(json)
    assert.equal(json,JSON.stringify(restored))
    scene.dispose();scene=restored;restores++
  }
}
function report(status,error){
  global.gc?.()
  const now=Date.now(),mem=process.memoryUsage()
  firstHeap ||= mem.heapUsed
  peakHeap=Math.max(peakHeap,mem.heapUsed)
  lastLog=now
  const data={started:new Date(started),at:new Date(now),until:new Date(until),status,elapsedSeconds:(now-started)/1000,
    batches,impacts:batches*shots.length,stageSteps:batches*12,restores,primitives,
    activeMs:Math.round(activeMs),baselineHeap:firstHeap,peakSampledHeap:peakHeap,heap:mem.heapUsed,rss:mem.rss,
    node:process.version,gc:!!global.gc,error}
  writeFileSync(path+'.json',JSON.stringify(data,null,2))
  appendFileSync(path+'.jsonl',JSON.stringify(data)+'\n')
}
function batch(){
  const start=performance.now()
  try{
    salvo(batches)
    checkStage(batches)
    batches++
    const cost=performance.now()-start
    activeMs+=cost
    if(Date.now()>=until){report('passed');return}
    if(Date.now()-lastLog>=60e3)report('running')
    setTimeout(batch,Math.min(Math.max(0,until-Date.now()),Math.max(40,100-cost)))
  }catch(e){report('failed',e.stack);process.exitCode=1}
}
batch()
