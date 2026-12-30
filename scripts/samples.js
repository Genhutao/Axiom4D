import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {Stage4, Random} from '../engine/index.js'
import {Runner4} from '../app/runner.js'
import {FlightRecording} from '../app/recording.js'

// Build a complete replay containing only game actions. Sample at 30 Hz
// to avoid rapidly alternating keys while the ship settles near a target.
const game=new Runner4().start()
const tape=new FlightRecording()
tape.start()
let tick=0,x=0,y=0
while(game.state==='running'){
  const p=game.player.position,g=game.nextGate
  const follow=d=>Math.abs(d)<.075?0:Math.sign(d)
  if(tick++%4===0) {
    x=g?follow(g.x-p[0]):0
    y=g?follow(g.y-p[1]):0
  }
  const control={x,y,shift:g?Math.sign(g.layer-game.layer):0}
  tape.record(control);game.update(1/120,control)
}
assert.equal(game.state,'won')
assert.equal(game.hp,5)
assert.equal(game.collected,40)
await writeFile('examples/perfect-flight.replay.json',tape.export())
console.log('Replay generated',tape.length,'ticks',game.score,'points')

// A four-dimensional enclosure, with two of the eight boundary slabs placed
// along W. The cluster repeatedly contracts and disperses as the bodies bounce.
const stage=new Stage4({gravity:[0,-.22,0,0],camera:{yaw:.51,pitch:-.41,distance4:5.4,distance3:12,zoom:.625}})
const rng=new Random(447)
for(let i=0;i<4;i++)for(const side of [-1,1]){
  const pos=[0,0,0,0],half=[1.7,1.7,1.7,1.7]
  pos[i]=side*1.7;half[i]=.02
  stage.add({id:'边界 '+'XYZW'[i]+(side>0?'+':'-'),mesh:'box4',position:pos,halfExtents:half,
    color:0x92b6ed,opacity:.13,faceOpacity:0,lineWidth:1,glow:0,body:{mass:0,restitution:1,friction:0}})
}
for(let i=0;i<16;i++) {
  const p=Array.from({length:4},(_,j)=>(i&1<<j)?.95:-.95)
  const velocity=p.map(x=>-x*rng.range(.47,1.02))
  const box=i%4===0
  stage.add({id:'粒子 '+String(i+1).padStart(2,'0'),mesh:['tesseract','cell24','crossPolytope4','simplex4'][i%4],
    position:p,spin:[0,.1,.23,0,.27,.14],scale:box?.11:.17,
    color:[0x9f82ff,0x5edcca,0xffbb56,0xff8eac][i%4],lineWidth:1.1,glow:2,faceOpacity:.06,
    body:{shape:box?'obb':'sphere',velocity,restitution:1,friction:0}})
}
await writeFile('examples/cluster.stage.json',JSON.stringify(stage,null,2))
for(let i=0;i<120*10;i++)stage.step()
for(const o of stage) assert.ok(o.transform.position.every(v=>Math.abs(v)<2))
console.log('Scene generated',stage.size,'objects')
