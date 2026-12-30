// Wall-clock endurance test. Run node --expose-gc bench/soak.js [seconds | ISO end time].
// Simulate the runner at 120 Hz, run a rotating geometry/slice workload at
// 30 Hz, and record post-GC heap at fixed intervals. No GPU or display needed.
import { performance } from 'node:perf_hooks'
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { Runner4 } from '../app/runner.js'
import { tesseract, simplex4, crossPolytope4, cell24, cell120, cell600, createSlicer4,
  rotation4, transformPoints4, Renderer4, Camera4 } from '../engine/index.js'

const arg=process.argv[2]||'60'
const start=Date.now()
const until=Number.isFinite(+arg)?start+1000*Number(arg):Date.parse(arg)
if(!(until>start)) throw RangeError('Expected duration in seconds or ISO time in the future')
mkdirSync('artifacts',{recursive:true})
const path='artifacts/soak-'+new Date(start).toISOString().replace(/[:.]/g,'-')
const game=new Runner4().start(),camera=new Camera4({yaw:.7,pitch:.2})
const driver={
  name:'finite-check',calls:0,
  begin(){this.calls=0},
  triangle(x,y,u,v,p,q){if(!Number.isFinite(x+y+u+v+p+q))throw Error('Non-finite triangle');this.calls++},
  line(x,y,u,v){if(!Number.isFinite(x+y+u+v))throw Error('Non-finite line');this.calls++},
  flush(){}
}
const renderer=new Renderer4({width:1280,height:720},{backend:driver})
const entries=[tesseract(),cell600(),simplex4(),cell120(),cell24(),crossPolytope4()].map(mesh=>({
  mesh,slicer:createSlicer4(mesh),v:new Float64Array(mesh.vertices.length)
}))
let ticks=0,frames=0,wins=0,losses=0,submissions=0,lastLog=start,peakHeap=0,baseline=0,maxFrame=0
const angles=[0,0,0,0,0,0], matrix=rotation4(),step=1/120
const startTime=performance.now()
function update() {
  const g=game.nextGate,p=game.player.position
  // Every third run exercises the failure/restart branch.
  const idle=(wins+losses)%3===2
  const input=!idle&&g ? {x:Math.sign(g.x-p[0]),y:Math.sign(g.y-p[1]),shift:g.layer-game.layer} : {}
  game.update(step,input)
  if(!p.every(Number.isFinite)) throw Error('Non-finite player')
  if(game.state!=='running') {
    if(idle) {assert.equal(game.state,'lost');losses++}
    else {assert.equal(game.state,'won');assert.equal(game.hp,5);assert.equal(game.collected,40);wins++}
    game.start()
  }
  ticks++
}
function frame() {
  const {mesh,slicer,v}=entries[frames%entries.length]
  for(let i=0;i<6;i++) angles[i]=frames*.0001*(i+1)
  rotation4(angles,matrix)
  transformPoints4(mesh.vertices,matrix,null,v)
  const cut=slicer.slice(.22*Math.sin(frames*.004),v)
  assert.equal(cut.dimension,3)
  assert.equal(cut.vertices.length/3-cut.edges.length/2+cut.faces.length,2)
  if(!cut.vertices.every(Number.isFinite)) throw Error('Non-finite slice')
  renderer.begin(camera).mesh(mesh,{matrix,pointSize:1}).mesh(cut).end()
  submissions+=driver.calls
  frames++
}
function report(status,error) {
  global.gc?.()
  const now=Date.now(),mem=process.memoryUsage()
  if(!baseline) baseline=mem.heapUsed
  peakHeap=Math.max(peakHeap,mem.heapUsed)
  const record={start:new Date(start),until:new Date(until),at:new Date(now),elapsed:(now-start)/1000,status,ticks,frames,wins,losses,
    submissions,baselineHeap:baseline,heap:mem.heapUsed,peakSampledHeap:peakHeap,rss:mem.rss,maxBatchMs:+maxFrame.toFixed(3),
    node:process.version,gc:!!global.gc,error}
  writeFileSync(path+'.json',JSON.stringify(record,null,2))
  appendFileSync(path+'.jsonl',JSON.stringify(record)+'\n')
  lastLog=now
}
function run() {
  try {
    const before=performance.now()
    const target=Math.floor((before-startTime)*.12)
    const max=Math.min(target,ticks+120)
    while(ticks<max) {
      update()
      if(ticks%4===0)frame()
    }
    maxFrame=Math.max(maxFrame,performance.now()-before)
    if(Date.now()>=until) {report('passed');return}
    if(Date.now()-lastLog>=60000)report('running')
    setTimeout(run,Math.min(32,Math.max(0,until-Date.now())))
  } catch(e) {
    report('failed',String(e.stack))
    process.exitCode=1
  }
}
report('running')
run()
