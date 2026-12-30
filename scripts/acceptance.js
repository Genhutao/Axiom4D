// End-to-end verification of the release, run one browser job at a time so
// concurrent compositors do not compete for the same graphics adapter.
import {spawn} from 'node:child_process'
import {mkdirSync,appendFileSync,writeFileSync} from 'node:fs'
import {cpus} from 'node:os'
const engines=process.argv[2]||'chromium,edge,firefox,webkit'
const output='artifacts/acceptance'
mkdirSync('artifacts',{recursive:true})
const record={start:new Date(),node:process.version,cpu:cpus()[0].model,engines,jobs:[]}
function save(){writeFileSync(output+'.json',JSON.stringify(record,null,2))}
async function run(label,file,args=[],env={}) {
  const job={label,started:new Date(),status:'running'}
  record.jobs.push(job)
  save()
  appendFileSync(output+'.log','\n'+job.started.toISOString()+' '+label+'\n')
  const proc=spawn(process.execPath,[file,...args],{env:{...process.env,...env},windowsHide:true})
  const log=data=>appendFileSync(output+'.log',data)
  proc.stdout.on('data',log);proc.stderr.on('data',log)
  const code=await new Promise(resolve=>proc.on('close',resolve))
  job.status=code===0?'passed':'failed'
  job.ended=new Date()
  save()
  if(code!==0)process.exitCode=1
}
await run('SDK and offline entry points','scripts/verify.js')
await run('Browser integration','scripts/browser-test.js',['--engines='+engines])
await run('WebGL driver lifecycle','scripts/pipeline-test.js',[engines])
await run('Complete flight playthrough','scripts/validate-replay.js',[engines])
for(let i=1;i<=3;i++) {
  for(const quality of i===2?['auto','fixed']:['fixed','auto']) {
    const order=i%2?engines:engines.split(',').reverse().join(',')
    await run('Frame pacing '+quality+' '+i,'bench/browser.js',[order],{
      BENCH_NAME:'release-'+quality+'-'+i,DYNAMIC_RESOLUTION:quality==='auto'?'1':'0',SAMPLES:'180'
    })
  }
}
record.ended=new Date()
save()
