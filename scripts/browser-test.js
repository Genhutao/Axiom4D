import { chromium, firefox, webkit } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { serve } from './serve.js'

const server=await serve()
const host='http://127.0.0.1:'+server.address().port+'/'
const local=pathToFileURL(resolve('Axiom4D.html')).href
const args=process.argv.slice(2)
const all=args.includes('--all')
const engines=args.find(x=>x.startsWith('--engines='))?.slice(10).split(',') || (all?['chromium','firefox','webkit']:['chromium'])
const results=[]
const failures=[]
await mkdir('artifacts',{recursive:true})

async function frame(page,count=2) {
  await page.evaluate(n=>new Promise(resolve=>{
    const next=()=>--n<=0?resolve():requestAnimationFrame(next)
    requestAnimationFrame(next)
  }),count)
}
async function save(page,id,name) {
  const pending=page.waitForEvent('download')
  await page.click(id)
  const dl=await pending
  const path='artifacts/'+name+'-'+dl.suggestedFilename()
  await dl.saveAs(path)
  return await readFile(path)
}
async function verify(engine, browser, backend, offline, full) {
  const page=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true})
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(75000)
  const errors=[]
  const id=engine+'-'+backend+(offline?'-file':'-http')
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('request',req=>{if(offline && req.url().startsWith('http'))errors.push('Network dependency '+req.url())})
  try {
    await page.goto((offline?local:host)+'?paused=1&backend='+backend)
    await page.waitForSelector('#models button')
    await frame(page)
    const name=await page.locator('#backend').textContent()
    assert.ok(['WebGL 2','WebGL 1','Canvas 2D'].includes(name),name)
    if(backend==='canvas')assert.equal(name,'Canvas 2D')
    if(engine==='chromium'&&backend==='webgl')assert.equal(name,'WebGL 1')
    if(engine==='chromium'&&backend==='webgl2')assert.equal(name,'WebGL 2')
    assert.equal(await page.locator('#models button').count(),6)
    assert.ok((await page.textContent('#topology')).includes('16顶点'))
    const expected=[16,5,8,24,600,120]
    for(let i=0;i<6;i++) {
      await page.locator('#models button').nth(i).click()
      await frame(page,1)
      assert.equal(await page.locator('.topology b').first().textContent(),''+expected[i])
      await page.click('[data-mode=slice]')
      await frame(page,1)
      assert.ok(await page.isVisible('#solid'))
      assert.equal(await page.isVisible('#empty'),false)
    }
    await page.click('#solid-switch')
    await frame(page)
    assert.ok(await page.isHidden('#solid'))
    await page.click('[data-mode=parallel]')
    await page.click('#reset')
    await page.click('#zero')
    const slide=async (selector,value)=>page.$eval(selector,(e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))},value)
    await slide('#rotate-XW',73)
    await slide('#distance',5.6)
    await page.click('#plus')
    assert.equal(await page.textContent('#scale'),'115%')
    await page.click('#fit')
    assert.equal(await page.textContent('#scale'),'100%')
    await page.click('[data-option=faces]')
    assert.equal(await page.getAttribute('[data-option=faces]','aria-checked'),'false')
    await page.click('#help')
    assert.ok(await page.isVisible('#guide'))
    await page.click('#close')
    if(full) {
      const config=await save(page,'#save',id)
      const data=JSON.parse(config.toString())
      assert.equal(data.angles[2],73)
      assert.equal(data.distance,5.6)
      await page.click('#zero')
      const upload=buffer=>page.setInputFiles('#file',{name:'test.json',mimeType:'application/json',buffer})
      await upload(config)
      await page.waitForFunction(()=>document.getElementById('rotate-XW').value==='73')
      await upload(Buffer.from('{"version":1}'))
      await page.waitForFunction(()=>document.getElementById('toast').textContent.includes('无效'))
      assert.equal(await page.inputValue('#rotate-XW'),'73')
      const png=await save(page,'#capture',id)
      assert.equal(png.toString('ascii',1,4),'PNG')
      assert.ok(png.length>4000)
      // Detect a valid-looking export that accidentally lost the WebGL layer.
      const bright=await page.evaluate(async encoded=>{
        const image=new Image()
        image.src='data:image/png;base64,'+encoded
        await image.decode()
        const cnv=document.createElement('canvas')
        cnv.width=image.width;cnv.height=image.height
        const ctx=cnv.getContext('2d')
        ctx.drawImage(image,0,0)
        const pixels=ctx.getImageData(0,0,cnv.width,cnv.height).data
        let count=0
        for(let i=0;i<pixels.length;i+=4) if(pixels[i+2]>200 && pixels[i+1]>100) count++
        return count
      },png.toString('base64'))
      assert.ok(bright>300,'PNG missing projected mesh: '+bright)
    }
    await page.click('#collapse')
    assert.equal(await page.isVisible('#panel'),false)
    await page.click('#show-panel')
    await page.click('#studio-tab')
    await page.click('#stage-solid')
    await frame(page)
    assert.ok(await page.isVisible('#solid'))
    await page.click('#stage-solid')
    await page.waitForSelector('#objects')
    assert.equal(await page.locator('#objects option').count(),4)
    await page.selectOption('#new-shape','cell24')
    await page.click('#add')
    assert.equal(await page.locator('#objects option').count(),5)
    await page.click('#duplicate')
    assert.equal(await page.locator('#objects option').count(),6)
    await page.click('#undo')
    assert.equal(await page.locator('#objects option').count(),5)
    await page.click('#redo')
    await page.click('#delete')
    await page.click('#studio-play')
    await page.waitForFunction(()=>parseFloat(document.getElementById('stage-time').textContent)>0)
    await page.click('#studio-stop')
    await frame(page)
    assert.equal(await page.textContent('#stage-time'),'0.00 s')
    if(full) {
      const stage=await save(page,'#stage-save',id)
      assert.equal(JSON.parse(stage.toString()).objects.length,5)
      await page.click('#new')
      assert.equal(await page.locator('#objects option').count(),0)
      await page.setInputFiles('#stage-file',{name:'level.json',mimeType:'application/json',buffer:stage})
      await page.waitForFunction(()=>document.getElementById('objects').options.length===5)
    }
    await page.click('#game-tab')
    assert.equal(await page.getAttribute('#sound','aria-pressed'),'false')
    await page.click('#start')
    await page.keyboard.press('e')
    await page.waitForFunction(()=>document.querySelector('#phase .on')?.textContent==='+1')
    await page.keyboard.press('Space')
    assert.equal(await page.textContent('#start'),'继续飞行')
    if(full) {
      const tape=await save(page,'#tape-save',id)
      assert.ok(JSON.parse(tape.toString()).runs.length>0)
      await page.setInputFiles('#tape-file',{name:'run.json',mimeType:'application/json',buffer:tape})
      await page.waitForFunction(()=>document.getElementById('toast').textContent.includes('回放结束'))
      assert.equal(await page.textContent('#phase .on'),'+1')
      assert.equal(await page.textContent('#start'),'继续飞行')
    }
    await page.click('#retry')
    assert.equal(await page.textContent('#phase .on'),'0')
    await page.click('#lab-tab')
    await page.setViewportSize({width:390,height:844})
    await frame(page)
    const bounds=await page.evaluate(()=>['.brand','nav','#help','#fullscreen','#transport','#models','#view'].map(s=>{
      const b=document.querySelector(s).getBoundingClientRect()
      return [s,b.left,b.right,b.top,b.bottom]
    }))
    for(const [s,l,r,t,b] of bounds) assert.ok(l>=0&&r<=391&&b>t,s+': '+[l,r,t,b])
    await page.click('#game-tab')
    assert.ok(await page.isVisible('#pad'))
    if(full&&existsSync('examples/sandbox.html')) {
      await page.goto(offline?pathToFileURL(resolve('examples/sandbox.html')).href:host+'examples/sandbox.html')
      await page.waitForSelector('#add')
      await page.click('#pause')
      await page.click('#add')
      assert.match(await page.textContent('#count'),/19/)
      await page.click('#impulse')
      await page.click('#reset')
      assert.match(await page.textContent('#count'),/18/)
    }
    if(full&&existsSync('examples/starter.html')) {
      await page.goto(pathToFileURL(resolve('examples/starter.html')).href)
      await page.click('canvas')
      assert.match(await page.textContent('body'),/点击继续/)
    }
    assert.deepEqual(errors,[])
    const result={id,version:browser.version(),backend:name,passed:true}
    results.push(result)
    console.log('PASS',id,result.version,name)
  } catch(e) {
    await page.screenshot({path:'artifacts/fail-'+id+'.png',timeout:5000}).catch(()=>{})
    throw Error(id+' '+e.stack+' '+errors.join('\n'))
  } finally {
    await page.close()
  }
}
try {
  for(const engine of engines) {
    const b={chromium,firefox,webkit,edge:chromium}[engine]
    let browser
    try {
      browser=await b.launch(engine==='edge'?{channel:'msedge'}:
        engine==='chromium'?{args:['--enable-unsafe-swiftshader']}:{})
      const plans=engine==='chromium'?[['webgl2',false,true],['webgl',true,false],['canvas',true,true]]:
        [['auto',false,true],['canvas',true,false]]
      for(const [backend,offline,full] of plans) {
        try {await verify(engine,browser,backend,offline,full)}
        catch(e){failures.push(String(e));console.error(String(e))}
      }
    } catch(e){failures.push(engine+': '+e.message);console.error(engine,e.message)}
    finally{await browser?.close()}
  }
} finally {
  server.close()
  await writeFile('artifacts/browser-tests-'+engines.join('-')+'.json',JSON.stringify({results,failures},null,2))
}
if(failures.length) process.exitCode=1
