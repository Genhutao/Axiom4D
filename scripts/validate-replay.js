import { chromium,firefox,webkit } from 'playwright'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFile, mkdir } from 'node:fs/promises'
const results=[],engines=(process.argv[2]||'chromium').split(',')
await mkdir('artifacts',{recursive:true})
for(const name of engines){
  const pw={chromium,firefox,webkit,edge:chromium}[name]
  const browser=await pw.launch(name==='edge'?{channel:'msedge'}:name==='chromium'?{args:['--enable-unsafe-swiftshader']}:{})
  try {
    const page=await browser.newPage({viewport:{width:1152,height:720},acceptDownloads:true})
    page.setDefaultTimeout(60000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.stack||String(e)))
    await page.goto(pathToFileURL(resolve('Axiom4D.html')).href+'?game=1')
    await page.waitForSelector('#tape-load')
    const backend=await page.textContent('#backend')
    const start=Date.now()
    await page.setInputFiles('#tape-file','examples/perfect-flight.replay.json')
    await page.waitForFunction(()=>document.getElementById('gate').textContent.includes('回放'))
    await page.waitForFunction(()=>document.getElementById('outcome').textContent!=='',undefined,{timeout:240000})
    const seconds=+((Date.now()-start)/1000).toFixed(2)
    const outcome=await page.textContent('#outcome')
    const score=await page.textContent('#score')
    const crystals=await page.locator('#flight-stats dd').nth(1).textContent()
    const hp=await page.locator('.life i:not(.off)').count()
    assert.equal(outcome,'抵达终点')
    assert.equal(score,'得分 08760')
    assert.equal(crystals,'40 / 40')
    assert.equal(hp,5)
    assert.deepEqual(errors,[])
    await page.screenshot({path:'artifacts/'+name+'-replay.png'})
    await page.click('#studio-tab')
    await page.setInputFiles('#stage-file','examples/cluster.stage.json')
    await page.waitForFunction(()=>document.getElementById('objects').options.length===24)
    await page.click('#stage-solid')
    await page.click('#studio-play')
    await page.waitForFunction(()=>parseFloat(document.getElementById('stage-time').textContent)>2)
    await page.click('#studio-stop')
    assert.deepEqual(errors,[])
    const row={name,version:browser.version(),backend,seconds,outcome,score,crystals,hp,clusterObjects:24}
    results.push(row)
    console.log('PASS',name,row)
    await writeFile('artifacts/replay-'+engines.join('-')+'.json',JSON.stringify(results,null,2))
  } finally{await browser.close()}
}
