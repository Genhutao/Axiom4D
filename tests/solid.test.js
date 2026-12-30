import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Camera4,SolidRenderer4,Stage4,tesseract,cell120,rotation4,transformPoints4,slice4} from '../engine/index.js'

function setup() {
  const driver={begin(){this.data=[]},draw(buf,n){this.data.push(...buf.subarray(0,n*7))},end(){},dispose(){}}
  const r=new SolidRenderer4({width:600,height:400},{backend:driver})
  return {r,driver}
}
test('renders a centered tesseract section and no geometry beyond the W span',()=>{
  const {r,driver}=setup()
  const mesh=tesseract()
  assert.equal(r.begin().mesh(mesh).end().triangles,12)
  assert.equal(driver.data.length,12*3*7)
  r.slice=1.01
  assert.equal(r.begin().mesh(mesh).end().triangles,0)
  r.begin().mesh(mesh,{position:[0,0,0,1]}).end()
  assert.equal(r.stats.triangles,12)
})
test('arbitrary camera basis, relative position and model orientation match explicit section transform',()=>{
  const {r,driver}=setup()
  const cam=new Camera4({view:rotation4([.4,.1,.2,.3,.5,.35]),position:[1,2,3,4]})
  const m=cell120(),matrix=rotation4([.1,.34,0,.7,.42,.19])
  const w=transformPoints4(m.vertices,matrix,[0,0,.3,-.1])
  const part=slice4(m,.2,transformPoints4(w,cam.view))
  r.slice=.2
  r.begin(cam).mesh(m,{matrix,position:[1,2,3.3,3.9]}).end()
  const implicit=driver.data
  r.begin(cam).section(part).end()
  assert.equal(driver.data.length,implicit.length)
  for(let i=0;i<implicit.length;i++)assert.ok(Math.abs(implicit[i]-driver.data[i])<1e-5)
})
test('near and far clipping are applied before perspective divide',()=>{
  const {r,driver}=setup()
  const camera=new Camera4({near3:.4,distance3:2})
  r.far=3
  r.begin(camera).section({vertices:[-1,0,2,1,1,-3,0,1,0],triangles:[0,1,2]}).end()
  assert.equal(r.stats.triangles,3)
  for(let i=0;i<driver.data.length;i+=7) {
    const z=driver.data[i+2],w=driver.data[i+3]
    assert.ok(w>=.4-1e-6&&w<=3+1e-6)
    assert.ok(Math.abs(z/w)<=1.00001)
  }
  r.far=.1
  assert.throws(()=>r.begin(camera),RangeError)
})
test('stage batches multiple objects and culls invisible or zero-opacity entries',()=>{
  const {r}=setup()
  const stage=new Stage4({objects:[{id:'a'},{id:'b',position:[2,0,0,0]},{id:'c',opacity:0},{id:'d',visible:false}]})
  assert.deepEqual(stage.render(r),{vertices:16,triangles:24,calls:1,points:0,lines:0,meshes:2})
})
test('solid CPU depth buffer resolves intersecting projections independently of submission order',()=>{
  const ctx={createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(img){this.pixels=img.data.slice()}}
  const canvas={width:160,height:120,getContext:()=>ctx}
  const r=new SolidRenderer4(canvas,{backend:'canvas'})
  const a={position:[0,0,1,0],color:0xff0022},b={position:[0,0,-2,0],color:0x00ff11}
  const mesh=tesseract()
  r.begin().mesh(mesh,a).mesh(mesh,b).end()
  const first=ctx.pixels
  const center=4*(60*160+80)
  assert.equal(first[center+3],255)
  assert.ok(first[center]>first[center+1])
  r.begin().mesh(mesh,b).mesh(mesh,a).end()
  assert.deepEqual(first,ctx.pixels)
  r.dispose()
})
test('invalid indices never use stale geometry and zero scale contributes no primitives',()=>{
  const {r}=setup()
  r.begin().mesh(tesseract())
  assert.throws(()=>r.section({vertices:[0,0,0],triangles:[0,1,2]}),RangeError)
  assert.throws(()=>r.section({vertices:[0,0],triangles:[]}),RangeError)
  assert.equal(r.begin().mesh(tesseract(),{scale:0}).end().triangles,0)
})
