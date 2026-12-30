import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Renderer4, Camera4, rotation4, slice4, tesseract, cell120, mixColor, clipSegment } from '../engine/index.js'

function recorder() {
  return {
    name:'test', begin(){ this.lines=[]; this.faces=[]; this.calls=0 },
    line(...v){ this.lines.push(v) }, triangle(...v){ this.faces.push(v) },
    flush(){this.calls++}, dispose(){}
  }
}
const view = () => new Renderer4({width:800,height:600},{backend:recorder()})
test('view-plane inverse round trips with combined rotations, scale and translation', () => {
  for (const orthographic of [false,true]) {
    const camera=new Camera4({orthographic,zoom:.73,yaw:.61,pitch:-.74,offsetX:10,offsetY:40,
      view:rotation4([1,2,3,4,5,6]),position:[1,-2,4,-8]})
    for(let i=0;i<100;i++) {
      const p=camera.unproject(200+i,270+2*i,-i*.005,i*.01)
      const q=camera.project(p)
      assert.ok(Math.abs(q[0]-200-i)<1e-9)
      assert.ok(Math.abs(q[1]-270-2*i)<1e-9)
    }
  }
})
test('clips against both near planes even when each endpoint violates a different plane', () => {
  const cam=new Camera4({near3:1,near4:1})
  const t=[]
  assert.ok(clipSegment(cam,[0,0,6,0,0,0,1,3],0,4,t))
  assert.deepEqual(t,[1/3, .75])
  assert.equal(clipSegment(cam,[0,0,1,0,0,0,-5,2],0,4,t),false)
  assert.equal(cam.project([0,0,0,5]),null)
  assert.equal(cam.project([0,0,9,0]),null)
  assert.throws(()=>new Camera4({near3:0}),RangeError)
})
test('mesh emits all boundary primitives. ring buffers expand and accept slices', () => {
  const r=view(), cube=tesseract()
  const stats=r.begin().mesh(cube,{pointSize:2}).end()
  assert.deepEqual(stats,{calls:1,meshes:1,vertices:16,triangles:48,lines:32,points:16})
  const dense=cell120()
  r.begin().mesh(dense,{faceOpacity:0}).end()
  assert.equal(r.stats.lines,1200)
  const buf=r.world
  r.begin().mesh(slice4(cube)).end()
  assert.equal(r.world,buf)
  assert.equal(r.stats.lines,12)
  assert.equal(r.stats.triangles,12)
  r.resize(320,240,4)
  assert.equal(r.canvas.width,640)
  assert.equal(r.canvas.height,480)
})
test('partially clipped triangles stay finite and fully hidden geometry is discarded',()=>{
  const r=view()
  const triangle={vertices:[-.1,0,0,0,.1,0,0,0,0,.1,0,10],edges:[0,1,1,2,2,0],faces:[[0,1,2]]}
  r.begin().mesh(triangle,{pointSize:1}).end()
  assert.equal(r.stats.points,2)
  assert.equal(r.stats.triangles,2)
  assert.equal(r.stats.lines,3)
  for(const v of [...r.driver.lines,...r.driver.faces]) assert.ok(v.every(Number.isFinite))
  for(const position of [[0,0,0,10],[0,0,10,0]]) {
    r.begin().mesh(triangle,{pointSize:3,position}).end()
    assert.equal(r.stats.points+r.stats.triangles+r.stats.lines,0)
  }
})
test('world segments and packed colors have consistent bounds',()=>{
  const r=view()
  r.begin()
  r.line([0,0,0,1],[0,0,0,10],0xffee00)
  r.line([0,0,0,11],[1,1,1,12],0xffffff)
  r.stroke(-1e5,1,1e5,1,0xffee00)
  r.end()
  assert.equal(r.stats.lines,2)
  assert.ok(r.driver.lines[1][0]>-10)
  assert.equal(mixColor(0x110000,0x330022,.5),0x220011)
  assert.equal(mixColor(0x110000,0x330022,10),0x330022)
})
