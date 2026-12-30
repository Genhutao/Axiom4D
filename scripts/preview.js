// Local visual regression captures. Run from the project root.
import { chromium } from 'playwright'
import { serve } from './serve.js'
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
await mkdir('artifacts',{recursive:true})
const server=await serve()
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{if(m.type()!=='debug') console.log(m.text())})
  const base='http://127.0.0.1:'+server.address().port+'/'
  await page.goto(base+'?paused=1&backend='+(process.argv[2]||'auto'))
  await page.waitForSelector('#models button',{timeout:8000})
  console.log(await page.locator('#backend').innerText())
  const shot=async name=>{
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
    await page.screenshot({path:'artifacts/'+name+'.png'})
  }
  await shot('workbench')
  await page.click('#studio-tab')
  await shot('studio')
  await page.click('#lab-tab')
  for(const [width,height,name] of [[1366,768,'notebook'],[390,844,'mobile']]) {
    await page.setViewportSize({width,height});await shot(name)
  }
  await page.setViewportSize({width:1440,height:900})
  await page.click('[data-mode=slice]');await shot('slice')
  if(existsSync('app/flight.js')) {
    await page.click('#game-tab');await shot('game')
    await page.click('#start');await page.waitForTimeout(1500);await shot('flight')
  }
} finally {await browser.close();server.close()}
