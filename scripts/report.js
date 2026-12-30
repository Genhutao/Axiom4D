// Produce human-readable results from this machine's actual local test runs.
import {readdirSync,readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync} from 'node:fs'
const path='artifacts/'
const names=readdirSync(path)
const read=file=>readFileSync(path+file,'utf8').replace(/^\uFEFF/,'')
const result=file=>JSON.parse(read(file))
const latest=prefix=>names.filter(n=>n.startsWith(prefix)&&n.endsWith('.jsonl')).sort().at(-1)
const stamp=d=>new Date(Date.parse(d)+28800000).toISOString().replace('T',' ').slice(0,19)
const count=n=>n.toLocaleString('en-US')
const mib=n=>(n/1048576).toFixed(2)
const pooled=(key)=>names.filter(n=>n.startsWith(key+'-')&&n.endsWith('.json')).sort((a,b)=>b.length-a.length)[0]
const jsonReport=(file)=>{if(!file)return null;return result(file)}
const browserFile=pooled('browser-tests'),fpsFile=pooled('fps'),pipeFile=pooled('pipeline'),replayFile=pooled('replay')
const ui=jsonReport(browserFile),fps=jsonReport(fpsFile),pipeline=jsonReport(pipeFile),replay=jsonReport(replayFile)
const unit=read('unit-tests.txt')
const passing=unit.match(/pass (\d+)/)?.[1]
const failing=unit.match(/fail (\d+)/)?.[1]
if(!passing||failing!=='0')throw Error('Unit suite not green')
if(ui?.failures.length)throw Error('Browser tests not green')
const logs=[]
const acceptance=existsSync(path+'acceptance.json')?result('acceptance.json'):null
const lines=['# 验证记录','',
  '报告生成于 '+stamp(new Date().toISOString())+'（北京时间）。统计来自本机运行。浏览器使用 Playwright 无头模式，移动布局通过调整视口验证。测试未覆盖实体手机和所有操作系统。','',
  '## 自动化检查','',
  '- Node.js '+process.version+' 测试通过 '+passing+' 项，失败 '+failing+' 项。测试覆盖数学、拓扑、裁剪、软件深度缓冲、物理、录制回放、场景和编辑流程。']
if(ui) {
  lines.push('- 浏览器功能检查通过 '+ui.results.length+' 组，覆盖入口加载、六个形体、切片、控制面板、文件往返、场景试运行、键盘切层和移动布局。完整模式还检查了下载的 PNG 是否含有发光图元。','',
    '| 测试 | 浏览器版本 | 实际后端 |','| --- | --- | --- |')
  for(const row of ui.results)lines.push('| '+row.id+' | '+row.version+' | '+row.backend+' |')
  lines.push('')
}
if(pipeline) {
  lines.push('同一画布上先后切换投影、实体、投影管线，通过 '+pipeline.filter(r=>!r.skipped).length+' 组像素检查。'+pipeline.filter(r=>r.restored).length+' 组 WebGL 2 环境实际触发上下文丢失并核对了恢复后的首帧。','')
}
if(replay) {
  lines.push('### 从离线文件回放完整游戏','',
    '录像固定为 6,480 个逻辑步，模拟时长 54 秒。下表记录从载入录像到通关的实际用时，受浏览器调度和低帧率补步上限影响。每次回放后都加载了 24 个物体的示例场景进行实体预览。','',
    '| 浏览器 | 用时 | 结果 | 得分 | 晶体 | 耐久 |','| --- | ---: | --- | ---: | ---: | ---: |')
  for(const r of replay)lines.push('| '+r.name+' | '+r.seconds+' s | '+r.outcome+' | '+parseInt(r.score.replace(/\D/g,''),10)+' | '+r.crystals+' | '+r.hp+' |')
  lines.push('')
}
if(fps) {
  lines.push('## 帧率与流畅度','',
    '平台为 '+fps.os+'，处理器为 '+fps.cpu+'。浏览器视口为 1366 × 768，画布为 '+fps.table[0].width+' × '+fps.table[0].height+'，像素比为 1。每场景先预热 25 帧，然后采集 '+fps.table[0].frames+' 个连续 requestAnimationFrame 间隔。每格依次为平均 FPS 和第 95 百分位帧间隔（毫秒），后者越低越好。','',
    '| 浏览器 | 图形后端 | 超立方体 | 120 胞体 | 实体截面 | 飞行游戏 |',
    '| --- | --- | ---: | ---: | ---: | ---: |')
  for(const engine of new Set(fps.table.map(r=>r.engine))) {
    const sample=fps.table.filter(r=>r.engine===engine)
    for(const name of new Set(sample.map(r=>r.name))) {
      const group=sample.filter(r=>r.name===name)
      lines.push('| '+engine+' | '+name+' | '+['8-cell','120-cell','slice','runner'].map(s=>{
        const r=group.find(x=>x.scenario===s)
        return r?r.fps.toFixed(2)+' / '+r.p95.toFixed(2):'未测'
      }).join(' | ')+' |')
    }
  }
  lines.push('','固定分辨率的测量保留了慢帧。后台负载、显卡驱动、浏览器图形策略都会改变帧率。Windows 上的 WebKit 测试构建不代表 macOS 或 iOS 的 Safari。在工作台默认模式下，持续慢帧会触发动态分辨率，暂停和导出图片时恢复原分辨率。','',
    '各环境返回的图形标识如下，部分浏览器会隐藏或泛化硬件名称。','')
  for(const r of fps.table.filter(r=>r.scenario==='8-cell'&&r.name!=='Canvas 2D'))lines.push('- '+r.engine+' '+r.version+' · '+r.renderer)
  lines.push('')
}
if(acceptance?.ended) {
  logs.push('acceptance.json')
  const failed=acceptance.jobs.filter(j=>j.status!=='passed')
  lines.push('### 发行包复测','','将浏览器任务串行执行，避免不同浏览器同时占用图形设备。通过 '+(acceptance.jobs.length-failed.length)+' / '+acceptance.jobs.length+' 项。')
  if(failed.length)lines.push('未通过的项目有 '+failed.map(j=>j.label).join('、')+'。')
  const runs=names.filter(n=>/^release-(auto|fixed)-[1-3]\.json$/.test(n))
  const rows=runs.flatMap(file=>{
    logs.push(file)
    const run=result(file)
    return run.table.map(t=>({...t,dynamic:run.dynamic}))
  })
  if(runs.length===6&&rows.length) {
    const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]
    lines.push('','每种模式重复三轮，每轮每场景采集 180 个帧间隔。表中是三轮平均 FPS 的中位数，每格顺序为固定分辨率 / 自适应分辨率。后一种模式只在持续慢帧时减小绘制缓冲。实际画布尺寸保存在原始记录中。','',
      '| 浏览器 | 后端 | 超立方体 | 120 胞体 | 实体截面 | 飞行游戏 |','| --- | --- | ---: | ---: | ---: | ---: |')
    for(const engine of new Set(rows.map(r=>r.engine))) {
      const sample=rows.filter(r=>r.engine===engine)
      for(const name of new Set(sample.map(r=>r.name))) {
        const group=sample.filter(r=>r.name===name)
        lines.push('| '+engine+' | '+name+' | '+['8-cell','120-cell','slice','runner'].map(s=>[false,true].map(d=>{
          const a=group.filter(x=>x.scenario===s&&x.dynamic===d).map(r=>r.fps)
          return a.length===3?median(a).toFixed(2):'样本不足'
        }).join(' / ')).join(' | ')+' |')
      }
    }
    lines.push('')
  }
}
lines.push('## CPU 基准','','下列结果只衡量相关功能和数据准备，不含屏幕显示。p50 为样本中位数，p95 为第 95 百分位。','','```text',read('node-benchmarks.txt').trim(),'```','','## 持续运行','','两组测试在开发过程中分别启动。进程使用启动时载入的模块，后续源码调整不会替换运行中的模块。首次采样、末次采样和采样峰值使用显式垃圾回收后的 JavaScript 堆数据。短期波动不能单独用于判断泄漏。','')
for(const [prefix,title] of [['soak-','关卡和切片'],['endurance-','高速碰撞与场景往返']]) {
  const file=latest(prefix)
  if(!file)continue
  const r=JSON.parse(read(file).trim().split('\n').at(-1))
  logs.push(file)
  if(prefix==='endurance-')logs.push(file.replace('.jsonl','-sources.json'))
  const duration=((r.elapsed??r.elapsedSeconds)/60).toFixed(1)
  lines.push('### '+title,'',
    '- '+stamp(r.start||r.started)+' 至 '+stamp(r.at)+'，共 '+duration+' 分钟。测试'+({running:'运行中',passed:'通过',failed:'失败'})[r.status]+'。')
  if(r.ticks!=null)lines.push('- 完成 '+count(r.ticks)+' 个逻辑步、'+count(r.frames)+' 次网格与截面校验、'+count(r.wins)+' 局完整通关和 '+count(r.losses)+' 局预期失败重开。')
  if(r.impacts!=null)lines.push('- 完成 '+count(r.impacts)+' 次预期高速命中、'+count(r.stageSteps)+' 次场景步进和 '+count(r.restores)+' 次存档恢复。每批校验响应方向、无预算溢出、坐标范围与软件光栅输出。')
  lines.push('- 初始、末次和采样峰值分别为 '+mib(r.baselineHeap)+'、'+mib(r.heap)+'、'+mib(r.peakSampledHeap)+' MiB。')
  if(r.error)lines.push('- 异常信息为 '+r.error)
  lines.push('')
}
lines.push('## 边界与复测','',
  '- 功能检查和帧率基准各自独立。通过交互检查并不保证任意场景下都能达到某一帧率。',
  '- Windows WebKit 测试环境缺少 Web Audio，音频功能保持静默。Chromium 与 Firefox 使用离线音频图验证了声道与释放，未播放到扬声器。',
  '- 透明投影会混合前后表面。需要严格遮挡时请选择实体切片。Canvas 2D 对密集网格的渐变和弱光晕采用近似。',
  '- 运行命令见 [README](../README.md)。原始记录位于 [results](./results/)。')
mkdirSync('docs/results',{recursive:true})
for(const file of [browserFile,fpsFile,pipeFile,replayFile,'unit-tests.txt','node-benchmarks.txt',...logs]){
  if(file&&existsSync(path+file))copyFileSync(path+file,'docs/results/'+file)
}
writeFileSync('docs/validation.md',lines.join('\n')+'\n')
console.log('Wrote validation report with '+passing+' unit tests, '+ui?.results.length+' browser runs and '+fps?.table.length+' frame timing sets.')
