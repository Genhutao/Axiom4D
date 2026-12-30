import { build } from 'esbuild'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
process.chdir(resolve(dirname(fileURLToPath(import.meta.url)),'..'))
const target=['chrome90','edge90','safari15.4','firefox100']
const license=(await readFile('LICENSE','utf8')).trim()
const options={bundle:true,target,charset:'utf8',minify:true,legalComments:'none',logLevel:'warning',
  banner:{js:'/*! Axiom 4D\n'+license+'\n*/'}}
async function bundle(entry) {
  const result=await build({...options,entryPoints:[entry],format:'iife',write:false})
  return result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
}
await mkdir('dist',{recursive:true})
const html=await readFile('index.html','utf8')
const css=await readFile('app/style.css','utf8')
const js=await bundle('app/main.js')
const standalone=html.replace('<link rel="stylesheet" href="./app/style.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="./app/main.js"></script>',()=>'<script>'+js+'</script>')
await writeFile('Axiom4D.html',standalone)
await build({...options,entryPoints:['engine/index.js'],format:'esm',outfile:'dist/axiom4d.js'})
await build({...options,entryPoints:['engine/index.js'],format:'iife',globalName:'Axiom4D',outfile:'dist/axiom4d.global.js'})
if(existsSync('engine/index.d.ts')) await copyFile('engine/index.d.ts','dist/axiom4d.d.ts')
for(const name of ['sandbox','starter']) {
  const entry='examples/'+name+'.js'
  if (!existsSync(entry)) continue
  const code=await bundle(entry)
  await writeFile('examples/'+name+'.html','<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Axiom 4D · '+name+'</title><link rel="icon" href="data:,"></head><body><script>'+code+'</script></body></html>')
}
console.log('Built Axiom4D.html ('+Buffer.byteLength(standalone)+' bytes), SDK and standalone examples.')
