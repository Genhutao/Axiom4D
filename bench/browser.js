// Measured requestAnimationFrame intervals, including compositor scheduling.
// The timings deliberately exclude browser startup, asset load and warm-up.
import { chromium, firefox, webkit } from 'playwright'
import { serve } from '../scripts/serve.js'
import { writeFile,mkdir } from 'node:fs/promises'
import { platform, cpus, release } from 'node:os'
const server=await serve()
const base='http://127.0.0.1:'+server.address().port+'/'
const samples=Number(process.env.SAMPLES||120)
const dynamic=process.env.DYNAMIC_RESOLUTION==='1'
const reportName=process.env.BENCH_NAME||'fps-'+(process.argv[2]||'chromium').split(',').join('-')
if(!/^[a-z0-9-]+$/i.test(reportName)||!Number.isInteger(samples)||samples<10)throw Error('Invalid benchmark options')
const engines=(process.argv[2]||'chromium').split(',')
const table=[]
await mkdir('artifacts',{recursive:true})
try {
  for(const engine of engines) {
    const b={chromium,edge:chromium,firefox,webkit}[engine]
    const browser=await b.launch(engine==='edge'?{channel:'msedge'}:engine==='chromium'?{args:['--enable-unsafe-swiftshader']}:{})
    try {
      for(const backend of ['auto','canvas']) {
        const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1,reducedMotion:'no-preference'})
        page.on('pageerror',e=>console.error(e))
        await page.goto(base+'?quality='+(dynamic?'auto':'fixed')+'&backend='+backend,{timeout:90000})
        await page.waitForSelector('#models button')
        const info=await page.evaluate(()=>{
          const canvas=document.getElementById('viewport')
          const name=document.getElementById('backend').textContent
          let renderer='Canvas 2D'
          if (name.startsWith('WebGL')) {
            const gl=canvas.getContext(name==='WebGL 2'?'webgl2':'webgl')
            const ext=gl.getExtension('WEBGL_debug_renderer_info')
            renderer=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
          }
          return {name,renderer,width:canvas.width,height:canvas.height}
        })
        for(const scenario of ['8-cell','120-cell','slice','runner']) {
          if(scenario==='120-cell')await page.locator('#models button').nth(4).click()
          if(scenario==='slice')await page.click('[data-mode=slice]')
          if(scenario==='runner'){await page.click('#game-tab');await page.click('#start')}
          const stats=await page.evaluate(n=>new Promise(done=>{
            const intervals=[]
            let last=0,warm=25
            const frame=now=>{
              if(warm-->0)last=now
              else{intervals.push(now-last);last=now}
              if(intervals.length<n){requestAnimationFrame(frame);return}
              intervals.sort((a,b)=>a-b)
              const fps=1000*n/intervals.reduce((a,b)=>a+b)
              const p=i=>+intervals[Math.ceil(n*i)-1].toFixed(2)
              done({frames:n,fps:+fps.toFixed(2),p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)})
            }
            requestAnimationFrame(frame)
          }),samples)
          const size=await page.evaluate(()=>{
            const c=document.querySelector('#solid:not([hidden])')||document.getElementById('viewport')
            return {finalWidth:c.width,finalHeight:c.height}
          })
          const row={engine,version:browser.version(),...info,scenario,...stats,...size}
          table.push(row)
          console.log(engine,info.name,scenario,stats.fps+' FPS, p95 '+stats.p95+' ms')
          await writeFile('artifacts/'+reportName+'.json',JSON.stringify({date:new Date(),dynamic,os:platform()+' '+release(),cpu:cpus()[0].model,table},null,2))
        }
        await page.close()
      }
    } finally{await browser.close()}
  }
} finally{server.close()}
