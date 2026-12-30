import { chromium,firefox,webkit } from 'playwright'
import { strict as assert } from 'node:assert'
import { serve } from './serve.js'
import { writeFile,mkdir } from 'node:fs/promises'
const server=await serve()
const results=[]
await mkdir('artifacts',{recursive:true})
const engines=(process.argv[2]||'chromium').split(',')
try {
  for(const engine of engines) {
    const b={chromium,edge:chromium,firefox,webkit}[engine]
    const browser=await b.launch(engine==='edge'?{channel:'msedge'}:engine==='chromium'?{args:['--enable-unsafe-swiftshader']}:{})
    try {
      const page=await browser.newPage()
      await page.goto('http://127.0.0.1:'+server.address().port+'/index.html?paused=1&backend=canvas',{timeout:90000})
      for(const backend of ['webgl2','webgl']) {
        const record=await page.evaluate(async backend=>{
          const {Renderer4,SolidRenderer4,tesseract}=await import('/engine/index.js')
          const c=document.createElement('canvas')
          c.width=160;c.height=120
          const result={backend}
          const wire=()=>new Renderer4(c,{backend})
          const solid=()=>new SolidRenderer4(c,{backend})
          let r=wire()
          if(!r.backend.startsWith('WebGL'))return {...result,skipped:'unavailable'}
          const gl=c.getContext(backend)
          const read=()=>{
            const pixel=new Uint8Array(4)
            gl.readPixels(80,60,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
            const code=gl.getError()
            if(code)throw Error('GL error '+code)
            return [...pixel]
          }
          const checkWire=()=>{
            r.begin()
            r.triangle(0,0,160,0,80,120,0xff0000)
            r.triangle(0,0,160,0,80,120,0x00ff00)
            r.end()
            return read()
          }
          result.first=checkWire()
          r.dispose()
          r=solid()
          r.begin().mesh(tesseract(),{color:0xff0000,position:[0,0,1,0]}).mesh(tesseract(),{color:0x00ff00,position:[0,0,-2,0]}).end()
          result.depth=read()
          r.far=8
          r.begin().section({vertices:[-1,-1,0,1,-1,0,0,1,0],triangles:[0,1,2]}).end()
          result.far=read()
          r.dispose()
          r=wire()
          result.reused=checkWire()
          const ext=gl.getExtension('WEBGL_lose_context')
          if(ext&&backend==='webgl2') {
            const event=type=>new Promise((ok,fail)=>{
              const id=setTimeout(()=>fail(Error('Timed out '+type)),10000)
              c.addEventListener(type,()=>{clearTimeout(id);ok()},{once:true})
            })
            const lost=event('webglcontextlost')
            ext.loseContext();await lost
            const restored=event('webglcontextrestored')
            await new Promise(ok=>requestAnimationFrame(ok))
            ext.restoreContext();await restored
            result.restored=checkWire()
          }
          r.dispose()
          return result
        },backend)
        console.log(engine,record)
        results.push({engine,...record})
        if(record.skipped) {assert.notEqual(engine,'chromium');continue}
        assert.deepEqual(record.first,[0,255,0,255])
        assert.deepEqual(record.reused,record.first)
        assert.ok(record.depth[0]>record.depth[1]&&record.depth[3]===255)
        assert.equal(record.far[3],255)
        if(record.restored)assert.deepEqual(record.restored,record.first)
      }
    } finally{await browser.close()}
  }
} finally {
  server.close()
  await writeFile('artifacts/pipeline-'+engines.join('-')+'.json',JSON.stringify(results,null,2))
}
