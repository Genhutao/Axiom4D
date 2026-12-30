import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Runner4} from '../app/runner.js'
import {FlightRecording} from '../app/recording.js'

test('only six game controls are captured, including partial analog movement and rapid phase changes',()=>{
  const rec=new FlightRecording()
  rec.start()
  const commands=[{x:-.42,y:.1,shift:1},{x:.5,y:-.8,shift:-1},{x:0,y:0,shift:0}]
  for(const c of commands)rec.record(c)
  const text=rec.export()
  assert.doesNotMatch(text,/Key[A-Z]/)
  const data=JSON.parse(text)
  data.runs[0].frame.values.push(['unexpected',.5])
  assert.throws(()=>rec.load(JSON.stringify(data)))
  assert.equal(rec.length,3)
  rec.replay()
  for(const c of commands)assert.deepEqual(rec.read(),c)
  assert.equal(rec.read(),null)
  rec.finish()
  assert.equal(rec.playing,false)
})
test('full game input export and import produce the same trajectory and score',()=>{
  const game=new Runner4().start(),rec=new FlightRecording()
  rec.start()
  while(game.state==='running') {
    const g=game.nextGate,p=game.player.position
    const c=g?{x:Math.sign(g.x-p[0]),y:Math.sign(g.y-p[1]),shift:Math.sign(g.layer-game.layer)}:{x:0,y:0,shift:0}
    rec.record(c)
    game.update(1/120,c)
  }
  const player=new Runner4().start(),other=new FlightRecording()
  other.load(rec.export())
  assert.ok(other.replay())
  for(let i=0;i<rec.length;i++)player.update(1/120,other.read())
  assert.equal(player.state,'won')
  assert.equal(player.collected,40)
  assert.equal(player.score,game.score)
  assert.deepEqual(player.player.position,game.player.position)
})
test('taking over mid-run retains the consumed prefix and drops all future input',()=>{
  const rec=new FlightRecording()
  rec.start()
  for(let i=0;i<100;i++)rec.record({x:1,y:0,shift:0})
  rec.replay()
  for(let i=0;i<31;i++)rec.read()
  rec.takeOver()
  assert.equal(rec.length,31)
  rec.record({x:-1,y:0,shift:1})
  rec.replay()
  for(let i=0;i<31;i++)assert.equal(rec.read().x,1)
  assert.deepEqual(rec.read(),{x:-1,y:0,shift:1})
  assert.equal(rec.read(),null)
})
