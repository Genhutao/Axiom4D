import { Renderer4, SolidRenderer4, GameLoop, Input, AudioBus4 } from '../engine/index.js'
import { Studio } from './studio.js'
import { FlightRecording } from './recording.js'
import { ResolutionPolicy } from './quality.js'
import { Lab, sky } from './lab.js'
import { icon, populateIcons } from './icons.js'
import { Runner4 } from './runner.js'
import { FlightView } from './flight.js'

populateIcons()
const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const quality=new ResolutionPolicy(params.get('quality')!=='fixed')
const view=$('view'),canvas=$('viewport'),guide=$('guide')
const backend=['webgl','webgl2','canvas'].includes(params.get('backend'))?params.get('backend'):'auto'
const renderer=new Renderer4(canvas,{backend})
let solid=null,display=renderer
$('backend').textContent=renderer.backend
let dirty=true, skyKey='',gameMode=false,studioMode=false,paused=false,panelClosed=false
const invalidate=()=>{dirty=true}
const lab=new Lab(invalidate)
const game=new Runner4()
const recording=new FlightRecording()
const studio=new Studio(invalidate,toast,download)
const audio=new AudioBus4()
$('sound').onclick=async ()=>{
  if(audio.enabled)audio.setMuted(true)
  else if(!await audio.enable())toast('此环境暂不支持播放音效')
  icon($('sound'),audio.enabled?'sound':'silent')
  $('sound').setAttribute('aria-pressed',audio.enabled)
  $('sound').title=audio.enabled?'关闭音效':'开启音效'
  $('sound').setAttribute('aria-label',$('sound').title)
}
const flight=new FlightView()
const action=$('start').parentElement
const input=new Input({target:window,element:canvas,bindings:{
  left:['KeyA','ArrowLeft','PadAxis0-','Pad14','TouchLeft'], right:['KeyD','ArrowRight','PadAxis0+','Pad15','TouchRight'],
  down:['KeyS','ArrowDown','PadAxis1+','Pad13','TouchDown'], up:['KeyW','ArrowUp','PadAxis1-','Pad12','TouchUp'],
  lower:['KeyQ','Pad4'], higher:['KeyE','Pad5'], select:['Pad0','Pad9']
}})
let flashTimer
function toast(message) {
  $('toast').textContent=message
  $('toast').hidden=false
  clearTimeout(flashTimer)
  flashTimer=setTimeout(()=>{ $('toast').hidden=true },2100)
}
function state() {
  const p=game.state
  const run=p==='running'&&!paused
  $('hud-pause').hidden=!run
  action.hidden=run
  const message=paused?'飞行已暂停':p==='won'?'抵达终点':p==='lost'?'耐久耗尽':''
  $('outcome').textContent=message
  $('start').textContent=paused?'继续飞行':p==='ready'?'开始飞行':'再飞一次'
  $('pause-game').textContent=run?(recording.playing?'暂停回放':'暂停飞行'):$('start').textContent
  $('replay').textContent=recording.playing?'接管飞行':'回放'
  $('replay').disabled=!recording.length||run&&!recording.playing
  $('tape-save').disabled=!recording.length||run
  $('tape-load').disabled=run
  $('retry').disabled=p==='ready'
  hud(true)
  invalidate()
}
const signed=n=>n>0?'+'+n:String(n)
let hudKey='',lastHud=0
function hud(force=false) {
  const key=[game.hp,game.nextGate?.index,game.layer,game.collected,game.state,recording.playing].join(':')
  const now=performance.now()
  if(key!==hudKey||force) {
    hudKey=key
    const g=game.nextGate
    $('gate').textContent=g?(recording.playing?'回放 ':'信标 ')+(g.index+1)+' / '+game.gates.length:'终点'
    document.querySelector('.life').innerHTML=Array.from({length:game.maxHp},(_,i)=>'<i class="'+(i>=game.hp?'off':'')+'"></i>').join('')
    const hint=!g||g.layer===game.layer?'':g.layer<game.layer?'按 Q 切换至 '+signed(g.layer):'按 E 切换至 '+signed(g.layer)
    $('phase').innerHTML='<span>W 层</span>'+[-1,0,1].map(l=>'<b class="'+(l===game.layer?'on':'')+'">'+signed(l)+'</b>').join('')+(hint?'<em>'+hint+'</em>':'')
  }
  if(force||now-lastHud>100) {
    $('score').textContent='得分 '+String(game.score).padStart(5,'0')
    document.querySelector('.progress span').style.width=(100*game.progress)+'%'
    const stats={'飞行距离':Math.round(game.distance)+' / '+Math.round(game.length)+' m','晶体':game.collected+' / '+game.crystals.length,'飞行速度':game.speed.toFixed(1)+' m/s','当前 W':game.player.position[3].toFixed(2),'目标 W':game.nextGate?signed(game.nextGate.layer):'—','用时':game.elapsed.toFixed(1)+' s'}
    $('flight-stats').innerHTML=Object.entries(stats).map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')
    lastHud=now
  }
}
function toggle() {
  if(studioMode){studio.play();return}
  if(!gameMode) {lab.toggle();return}
  if(game.state==='running') paused=!paused
  else {game.start();recording.start();paused=false}
  state()
}
function restart() {
  if(studioMode)$('studio-fit').click()
  else if(gameMode) {game.start();recording.start();paused=false;state()}
  else lab.fit()
}
function showGame(value,edit=false) {
  if(value===gameMode&&edit===studioMode) return
  if(studioMode){studio.up();if(studio.d.preview)studio.d.paused=true}
  if(!value && game.state==='running') paused=true
  if(!value)audio.stopAll()
  gameMode=value
  studioMode=edit
  document.body.classList.toggle('game',value)
  document.body.classList.toggle('studio',edit)
  $('studio-hud').hidden=$('studio-controls').hidden=!edit
  $('game-hud').hidden=$('game-controls').hidden=!value
  $('panel-title').textContent=value?'飞行控制':edit?'场景编辑':'场景控制'
  $('lab-tab').setAttribute('aria-pressed',!value&&!edit)
  $('studio-tab').setAttribute('aria-pressed',edit)
  $('game-tab').setAttribute('aria-pressed',value)
  $('panel').scrollTop=0
  canvas.setAttribute('aria-label',value?'方向键移动，Q 和 E 切换 W 层':edit?'拖动物体中心移动，拖动背景旋转视角':'拖动旋转视角，按住 Shift 拖动进行四维旋转，滚轮缩放')
  if(edit)studio.sync()
  input.reset()
  state()
}
$('game-tab').onclick=()=>showGame(true)
$('studio-tab').onclick=()=>showGame(false,true)
$('lab-tab').onclick=()=>showGame(false)
$('start').onclick=$('pause-game').onclick=$('hud-pause').onclick=toggle
$('retry').onclick=restart
function replay(){
  if(!recording.replay())return
  game.start();paused=false;state()
}
$('replay').onclick=()=>{
  if(recording.playing){recording.takeOver();paused=false;state()}
  else replay()
}
$('tape-save').onclick=()=>download(new Blob([recording.export()],{type:'application/json'}),'Axiom4D.replay.json')
$('tape-load').onclick=()=>$('tape-file').click()
$('tape-file').onchange=async e=>{
  const f=e.target.files[0]
  if(!f)return
  try{
    if(f.size>4*1024*1024)throw Error()
    recording.load(await f.text())
    replay()
  }catch{toast('无法读取飞行录像')}
  e.target.value=''
}
$('metrics').onclick=()=>{ $('readout').hidden=!$('readout').hidden;invalidate() }
$('help').onclick=()=>{
  if(gameMode&&game.state==='running'&&!paused) toggle()
  guide.showModal()
}
$('close').onclick=()=>guide.close()
guide.addEventListener('click',e=>{
  const rect=guide.getBoundingClientRect()
  if(e.target===guide && (e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)) guide.close()
})
function layout() {
  document.body.classList.toggle('collapsed',panelClosed)
  requestAnimationFrame(resize)
}
$('collapse').onclick=()=>{panelClosed=true;layout()}
$('show-panel').onclick=()=>{panelClosed=false;layout()}
async function fullscreen() {
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else if(document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
    else throw Error()
  } catch { toast('此浏览器或窗口不支持全屏') }
}
document.addEventListener('fullscreenchange',()=>{
  icon($('fullscreen'),document.fullscreenElement?'shrink':'expand')
  resize()
})
$('fullscreen').onclick=fullscreen
function download(blob,filename) {
  if(!blob) {toast('导出失败');return}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('save').onclick=()=>download(new Blob([JSON.stringify(lab.s,null,2)],{type:'application/json'}),'Axiom4D.scene.json')
$('load').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file) return
  try {
    if(file.size>65536) throw Error()
    lab.import(JSON.parse(await file.text()))
    toast('场景已载入')
  } catch { toast('场景文件无效，已保留当前场景') }
  e.target.value=''
}
$('capture').onclick=()=>{
  const c=document.createElement('canvas')
  if(quality.sample(0,false))resize()
  draw(performance.now())
  c.width=display.canvas.width;c.height=display.canvas.height
  const ctx=c.getContext('2d')
  ctx.drawImage($('sky'),0,0,c.width,c.height)
  ctx.drawImage(display.canvas,0,0)
  c.toBlob(b=>download(b,'Axiom4D.png'))
}
document.addEventListener('keydown',e=>{
  if(guide.open||e.altKey||e.repeat||e.isComposing||e.target.matches('input:not([type=range]),select,textarea'))return
  if(e.ctrlKey||e.metaKey) {
    if(studioMode&&e.code==='KeyZ') {e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
    return
  }
  if(studioMode&&e.code==='Escape')$('studio-stop').click()
  if(studioMode&&e.code==='Delete')$('delete').click()
  if(e.code==='Space'&&e.target.matches('button')&&keyboardFocus)return
  if(e.code==='Space') {e.preventDefault();toggle()}
  if(e.code==='KeyF') fullscreen()
  if(e.code==='KeyR') restart()
  if(gameMode&&e.code==='Escape'&&game.state==='running'&&!paused) toggle()
})
let keyboardFocus=false
document.addEventListener('keydown',e=>{if(e.code==='Tab')keyboardFocus=true},true)
document.addEventListener('pointerdown',()=>{keyboardFocus=false},true)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&gameMode&&game.state==='running'&&!paused) toggle()
  invalidate()
})
const pointers=new Map()
function pinch() {
  const [a,b]=pointers.values()
  return Math.hypot(a.x-b.x,a.y-b.y)
}
canvas.addEventListener('pointerdown',e=>{
  if(gameMode || e.button!==0) return
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if(studioMode) {
    const rect=canvas.getBoundingClientRect()
    if(pointers.size===1)studio.down(e.clientX-rect.left,e.clientY-rect.top)
    else studio.up()
  }
})
canvas.addEventListener('pointermove',e=>{
  const p=pointers.get(e.pointerId)
  if(!p||gameMode) return
  const old=pointers.size===2?pinch():0
  const dx=e.clientX-p.x, dy=e.clientY-p.y
  p.x=e.clientX;p.y=e.clientY
  if(pointers.size===2) {if(old>1)(studioMode?studio:lab).zoom(pinch()/old)}
  else if(studioMode)studio.move(dx,dy)
  else lab.drag(dx,dy,e.shiftKey)
})
for(const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,e=>{
  if(pointers.delete(e.pointerId)&&studioMode)studio.up(name==='pointercancel')
})
canvas.addEventListener('wheel',e=>{
  if(gameMode) return
  e.preventDefault()
  const target=studioMode?studio:lab
  target.zoom(Math.exp(Math.max(-.25,Math.min(.25,-e.deltaY*(e.deltaMode ? .045 : .0012)))))
},{passive:false})
const pad=$('pad')
let touchId
function movePad(e) {
  if(e.pointerId!==touchId) return
  const rect=pad.getBoundingClientRect()
  let x=(e.clientX-rect.left-rect.width/2)*3/rect.width
  let y=(e.clientY-rect.top-rect.height/2)*3/rect.height
  const m=Math.max(1,Math.hypot(x,y))
  x/=m;y/=m
  pad.firstElementChild.style.transform='translate('+x*28+'px,'+y*28+'px)'
  input.set('TouchLeft',Math.max(0,-x)).set('TouchRight',Math.max(0,x))
  input.set('TouchUp',Math.max(0,-y)).set('TouchDown',Math.max(0,y))
}
pad.onpointerdown=e=>{touchId=e.pointerId;pad.setPointerCapture(touchId);movePad(e)}
pad.onpointermove=movePad
pad.onlostpointercapture=e=>{
  if(e.pointerId!==touchId) return
  touchId=null
  pad.firstElementChild.style.transform=''
  for(const d of ['Left','Right','Up','Down']) input.set('Touch'+d,0)
}
for(const el of document.querySelectorAll('[data-touch]')) {
  el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);input.set(el.dataset.touch,1)}
  el.onlostpointercapture=()=>input.set(el.dataset.touch,0)
}
function resize() {
  if(!view.clientWidth||!view.clientHeight) return
  const ratio=Math.min(2,window.devicePixelRatio||1)*quality.ratio
  renderer.resize(view.clientWidth,view.clientHeight,ratio)
  solid?.resize(view.clientWidth,view.clientHeight,ratio)
  invalidate()
}
new ResizeObserver(resize).observe(view)
window.addEventListener('resize',resize)
canvas.addEventListener('webglcontextrestored',invalidate)
$('solid').addEventListener('webglcontextrestored',invalidate)
function draw(now) {
  const solidMode=!gameMode&&(studioMode?studio.solid:lab.s.solid&&lab.s.mode==='slice')
  if(solidMode&&!solid) {
    solid=new SolidRenderer4($('solid'),{backend})
    solid.resize(renderer.width,renderer.height,renderer.pixelRatio)
  }
  if(display!==(solidMode?solid:renderer)) {
    display=solidMode?solid:renderer
    $('solid').hidden=!solidMode
    canvas.style.opacity=solidMode?'0':'1'
    $('backend').textContent=display.backend
  }
  const {width:w,height:h,pixelRatio:d}=renderer
  const grid=studioMode||lab.s.grid
  const key=[w,h,d,gameMode,grid].join('-')
  if(skyKey!==key) {
    skyKey=key
    sky($('sky'),w,h,grid,gameMode,d)
  }
  if(gameMode) {flight.render(renderer,game,now);hud()}
  else if(studioMode)studio.render(display,now)
  else lab.render(display,now)
}
let frames=0, last=performance.now(),work=0
const loop=new GameLoop({
  hz:120,maxSteps:24,
  update(dt){
    input.poll()
    if(guide.open) return
    if(input.pressed('select')) toggle()
    if(studioMode){studio.update(dt);return}
    if(!gameMode) {lab.update(dt);return}
    if(paused||game.state!=='running') return
    let control
    if(recording.playing){
      control=recording.read()
      if(!control){recording.finish();paused=true;state();toast('回放结束，可继续飞行');return}
    }else{
      control={x:input.axis('left','right'),y:input.axis('down','up'),
        shift:Number(input.pressed('higher'))-Number(input.pressed('lower'))}
      recording.record(control)
    }
    const events=game.update(dt,control)
    if(audio.enabled&&events.length)audio.setListener(game.player.position)
    for(const event of events) {
      if(audio.enabled) audio.effect(event.type,event.position)
      if(event.type==='won'||event.type==='lost'){recording.finish();state()}
      if(event.type==='hit') toast('撞击屏障  ·  耐久 −1')
    }
  },
  render(alpha,elapsed){
    const now=performance.now()
    const active=gameMode?(!paused&&['running','ready'].includes(game.state)):studioMode?studio.d.running:lab.s.running
    if(quality.sample(elapsed,active&&!guide.open))resize()
    if(dirty||active&&!guide.open){
      draw(now)
      frames++;work+=performance.now()-now
      dirty=false
    }
    if(now-last>=650) {
      $('fps').textContent=active&&!guide.open ? Math.round(1000*frames/(now-last))+' FPS':'已暂停'
      if(!$('readout').hidden) {
        const s=display.stats
        $('readout').textContent=display.backend+'   '+display.canvas.width+' × '+display.canvas.height+'\nCPU 提交  '+(work/(frames||1)).toFixed(2)+' ms\n绘制调用  '+s.calls+'\n顶点      '+s.vertices+'\n线段      '+s.lines+'\n三角形    '+s.triangles+'\n固定步长  120 Hz'
      }
      frames=work=0;last=now
    }
  }
})
resize()
if(params.get('game')==='1')showGame(true)
else if(params.get('studio')==='1')showGame(false,true)
if(params.get('paused')==='1') lab.toggle(false)
loop.start()
