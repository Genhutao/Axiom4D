import { Camera4, Renderer4, rotation4, tesseract, cell120, cell600 } from '../engine/index.js'
import { GLBackend } from '../engine/backends.js'

// Exercise the real CPU transform, clipping, and packing code without including
// a fictitious GPU timing in the number.
const backend=Object.assign(Object.create(GLBackend.prototype),{
  name:'packing-only', floats:new Float32Array(8*6144),
  begin(){ this.count=this.calls=0 }, flush(){this.count=0;this.calls++}
})
backend.words=new Uint32Array(backend.floats.buffer)
const r=new Renderer4({width:1600,height:900},{backend})
const cam=new Camera4({yaw:.35,pitch:.5})
const angles=[.1,.2,.3,.4,.5,.6], opts={glow:4,pointSize:3,matrix:rotation4()}
for (const mesh of [tesseract(),cell600(),cell120()]) {
  const step=()=>{ angles[2]+=.001;rotation4(angles,opts.matrix);r.begin(cam).mesh(mesh,opts).end() }
  for (let i=0;i<300;i++) step()
  const times=[]
  for (let i=0;i<30;i++) {
    const t=performance.now()
    for(let j=0;j<50;j++) step()
    times.push((performance.now()-t)/50)
  }
  times.sort((a,b)=>a-b)
  console.log(mesh.cells.length+' cells, CPU projection + GPU buffer packing: median '+times[15].toFixed(4)+' ms/frame, p95 '+times[28].toFixed(4)+' ms/frame (50-frame batches)')
}
