import { StudioDocument, demoStage, shapes } from './document.js'
import { PLANES4 } from '../engine/math.js'
import { icon } from './icons.js'
const $=id=>document.getElementById(id)
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const rad=Math.PI/180
const maxFileBytes=8*1024*1024
const options=(items,el,value)=>{
  el.replaceChildren()
  for(const [id,name] of items)el.add(new Option(name,id,false,id===value))
}
function number(value){return +Number(value).toFixed(4)}
// A number field commits during blur, before the browser focuses the next
// control. Preserve its neighbours so mouse and Tab navigation remain valid.
function field(parent,index,label,value,change,{min=-1e6,max=1e6,step=.1}={}) {
  let row=parent.children[index]
  if(!row) {
    row=document.createElement('label')
    row.textContent=label
    const input=document.createElement('input')
    input.type='number'
    input.onkeydown=e=>{if(e.code==='Enter')input.blur()}
    row.append(input)
    parent.append(row)
  } else row.firstChild.nodeValue=label
  const input=row.lastElementChild
  input.value=number(value)
  input.min=min;input.max=max;input.step=step
  input.onchange=()=>{
    if(!Number.isFinite(input.valueAsNumber)) {input.value=number(value);return}
    change(clamp(input.valueAsNumber,min,max))
  }
}
function group(id,labels,values,fn,factor=1,step=.1) {
  const parent=$(id)
  labels.forEach((key,i)=>field(parent,i,key,values[i]*factor,v=>fn(i,v/factor),{step}))
}
function refreshGroup(id,values,factor=1) {
  const rows=$(id).children
  for(let i=0;i<values.length;i++) {
    const input=rows[i].lastElementChild, value=number(values[i]*factor)
    if(input.valueAsNumber!==value)input.value=value
  }
}

export class Studio {
  constructor(invalidate,toast,download) {
    this.d=new StudioDocument()
    this.toast=toast
    this.invalidate=invalidate
    this.drag=null
    this.lastRender=0
    this.temp=new Float64Array(4)
    this.pickPoint=new Float64Array(3)
    this.solid=false
    this.depth=0
    $('stage-solid').onclick=()=>this.setSolid(!this.solid)
    $('section-depth').firstElementChild.oninput=e=>{
      this.depth=clamp(+e.target.value||0,-10000,10000)
      this.invalidate()
    }
    $('section-depth').firstElementChild.onchange=e=>{e.target.value=this.depth}
    const d=this.d
    options(Object.entries(shapes),$('new-shape'),'tesseract')
    const on=(id,fn)=>{$(id).onclick=()=>this.change(fn)}
    on('add',()=>d.add($('new-shape').value))
    on('duplicate',()=>d.duplicate())
    on('delete',()=>d.remove())
    on('undo',()=>d.history())
    on('redo',()=>d.history(true))
    on('new',()=>d.load({camera:{yaw:.25,pitch:-.19,zoom:.78}}))
    on('preset',()=>d.load(demoStage()))
    on('studio-play',()=>this.play())
    on('studio-stop',()=>d.stop())
    on('studio-fit',()=>{
      const c=d.stage.camera
      c.position.fill(0);c.zoom=.78;c.offsetX=c.offsetY=0
      c.yaw=.25;c.pitch=-.19;c.view=null
    })
    $('stage-save').onclick=()=>{
      try {
        const data=d.stage.toJSON()
        const encode=spaces=>new Blob([JSON.stringify(data,null,spaces)],{type:'application/json'})
        let file=encode(2)
        if(file.size>maxFileBytes)file=encode(0)
        if(file.size>maxFileBytes) {toast('场景超过 8 MB，请减少对象后再导出');return}
        download(file,'Axiom4D.stage.json')
      } catch {toast('场景数值超出存档范围，请检查参数或停止试运行')}
    }
    $('stage-open').onclick=()=>$('stage-file').click()
    $('stage-file').onchange=async e=>{
      const f=e.target.files[0]
      if(!f)return
      try {
        if(f.size>maxFileBytes)throw Error()
        const data=JSON.parse(await f.text())
        if(!Array.isArray(data.objects))throw Error()
        this.up()
        d.load(data)
        this.sync()
        toast('场景已载入')
      }catch{toast('无法载入此文件，需要 Stage4 格式的场景')}
      e.target.value=''
    }
    $('objects').onchange=e=>{
      const selected=e.target.value
      this.up()
      d.selected=selected
      this.sync()
    }
    $('obj-name').onchange=e=>{
      const name=e.target.value.trim()
      this.edit(o=>{o.id=name;return name})
    }
    $('obj-color').onchange=e=>this.edit(o=>{o.color=parseInt(e.target.value.slice(1),16)})
    $('obj-visible').onchange=e=>this.edit(o=>{o.visible=e.target.checked})
    $('body-type').onchange=e=>this.change(()=>d.setBody(e.target.value))
    this.sync()
  }
  setSolid(enabled) {
    this.up()
    this.solid=enabled
    $('stage-solid').setAttribute('aria-pressed',enabled)
    $('section-depth').hidden=!enabled
    $('studio-hints').textContent=enabled?'调整 W 位置查看截面 · 拖动旋转视角':'拖动物体中心移动 · 拖动背景旋转视角 · 滚轮缩放'
    this.invalidate()
  }
  change(fn) {
    this.up()
    try {fn()}catch(e) {
      this.toast(e.message.includes('budget')?'已达到场景容量上限':'无法修改，请检查名称与数值')
    }
    this.sync()
  }
  edit(fn){this.change(()=>this.d.edit(fn))}
  play(){
    this.up()
    if(this.d.running)this.d.paused=true
    else this.d.play()
    this.sync()
  }
  sync() {
    const d=this.d,sim=!!d.preview,o=d.current,s=d.stage
    const disabled=(id,v)=>{$(id).disabled=!!v}
    $('object-count').textContent=s.size+' 个物体'
    $('studio-mode').textContent=sim?(d.running?'试运行中':'已暂停'):'编辑模式'
    $('studio-play').title=d.running?'暂停':'试运行'
    $('studio-play').setAttribute('aria-label',$('studio-play').title)
    icon($('studio-play'),d.running?'pause':'play')
    disabled('studio-stop',!sim)
    disabled('undo',sim||!d.undoStack.length)
    disabled('redo',sim||!d.redoStack.length)
    disabled('delete',sim||!o)
    disabled('duplicate',sim||!o)
    for(const key of ['add','new','preset','new-shape','stage-open','fields','gravity-fields'])disabled(key,sim)
    options(Array.from(s,entry=>[entry.id,entry.id+'  ·  '+shapes[entry.mesh]]),$('objects'),d.selected)
    disabled('objects',!o)
    $('fields').hidden=!o
    $('no-object').hidden=!!o
    $('sim-info').hidden=!sim
    const axes=['X','Y','Z','W']
    group('gravity',axes,s.world.gravity,(i,v)=>this.edit((o,data)=>{data.gravity[i]=v}))
    if(o) {
      $('obj-name').value=o.id
      $('obj-color').value='#'+o.material.color.toString(16).padStart(6,'0')
      $('obj-visible').checked=o.visible
      const t=o.transform
      group('position',axes,t.position,(i,v)=>this.edit(e=>{e.position[i]=v;e.previousPosition[i]=v}))
      group('rotation',PLANES4,t.rotation,(i,v)=>this.edit(e=>{e.rotation[i]=v;e.previousRotation[i]=v}),1/rad,5)
      group('spin',PLANES4,t.spin,(i,v)=>this.edit(e=>{e.spin[i]=v}),1/rad,5)
      field($('appearance'),0,'缩放',t.scale,v=>this.edit(e=>{
        // Preserve relative collider size on uniform scale edits.
        const ratio=v/e.scale
        e.scale=v
        if(e.body?.radius)e.body.radius*=ratio
        if(e.body?.halfExtents)e.body.halfExtents=e.body.halfExtents.map(x=>x*ratio)
      }),{min:.001,max:100})
      field($('appearance'),1,'不透明度',o.material.opacity,v=>this.edit(e=>{e.opacity=v}),{min:0,max:1,step:.05})
      const b=o.body
      $('body-type').value=b?((b.kinematic?'kinematic':b.mass>0?'dynamic':'static')+'-'+b.shape):'off'
      $('body-opt').hidden=!b
      if(b) {
        group('velocity',axes,b.velocity,(i,v)=>this.edit(e=>{e.body.velocity[i]=v}))
        const parent=$('mass')
        let i=0
        if(b.mass>0)field(parent,i++,'质量',b.mass,v=>this.edit(e=>{e.body.mass=v}),{min:.001})
        field(parent,i++,'恢复系数',b.restitution,v=>this.edit(e=>{e.body.restitution=v}),{min:0,max:1,step:.05})
        while(parent.children.length>i)parent.lastElementChild.remove()
      }
    }
    this.invalidate()
  }
  update(dt) {
    try {this.d.step(dt)} catch(error) {
      if(!this.d.preview)throw error
      this.d.stop()
      this.sync()
      this.toast('试运行出错，已恢复编辑场景')
    }
  }
  down(x,y) {
    const d=this.d,c=d.stage.camera
    let nearest=null,best=30
    if(!d.preview&&!this.solid)for(const o of d.stage) {
      if(!o.visible)continue
      const p=c.project(o.transform.position,this.pickPoint)
      if(!p)continue
      const dist=Math.hypot(p[0]-x,p[1]-y)
      if(dist<best) {best=dist;nearest=o}
    }
    if(nearest) {
      d.selected=nearest.id
      this.sync()
      d.beginDrag()
      const a=nearest.transform.position
      const w=c.toClip(a[0],a[1],a[2],a[3],this.temp)
      const depth=(c.distance3*this.temp[3]-this.temp[2])/c.k
      const p=c.project(a,this.pickPoint)
      this.drag={depth,w,x:p[0],y:p[1]}
    }
  }
  move(dx,dy) {
    const d=this.d,c=d.stage.camera,g=this.drag
    if(g&&d.current) {
      g.x+=dx;g.y+=dy
      const p=c.unproject(g.x,g.y,g.depth,g.w,this.temp)
      if(p&&p.every(value=>Math.abs(value)<=1e12))d.current.transform.teleport(p)
    } else c.orbit(dx*.007,dy*.007)
    this.invalidate()
  }
  up(cancel=false) {
    if(!this.drag)return
    this.drag=null
    this.d.endDrag(cancel)
    this.sync()
  }
  zoom(v) {
    const c=this.d.stage.camera
    c.zoom=clamp(c.zoom*v,.08,5)
    this.invalidate()
  }
  render(r,now) {
    const d=this.d,s=d.stage
    if(this.solid) {
      // The shared solid renderer defaults to a 1000-unit far plane, but a
      // valid imported camera can place even its near plane beyond that.
      const far=r.far
      try {
        r.slice=this.depth
        r.far=Math.max(far,2*s.camera.distance3)
        r.begin(s.camera)
        s.draw(r)
        r.end()
      } catch {
        this.setSolid(false)
        this.toast('无法绘制该截面，已切换回投影视图')
        // The host clears its dirty flag after render() returns.
        queueMicrotask(this.invalidate)
        return
      } finally { r.far=far }
      $('studio-hints').textContent=r.stats.triangles?'调整 W 位置查看截面 · 拖动旋转视角':'此处没有实体截面，请调整 W 位置'
    } else {
      r.begin(s.camera)
      s.draw(r)
      if(!d.preview)this.handles(r,s)
      r.end()
    }
    if(now-this.lastRender>100||!d.running) {
      $('stage-time').textContent=s.time.toFixed(2)+' s'
      const o=d.current
      if(o&&(d.preview||this.drag)) {
        refreshGroup('position',o.transform.position)
        refreshGroup('rotation',o.transform.rotation,1/rad)
        if(o.body)refreshGroup('velocity',o.body.velocity)
      }
      this.lastRender=now
    }
  }
  handles(r,s) {
    const current=this.d.current
    for(const o of s) {
      if(!o.visible)continue
      const p=s.camera.project(o.transform.position,this.pickPoint)
      if(!p)continue
      const [x,y]=p
      r.dot(x,y,5,0x090b15,.91)
      r.dot(x,y,2.6,0xfafafa,1)
      if(o===current) {
        for(let i=0;i<4;i++) {
          const dx=i&1?1:-1,dy=i&2?1:-1
          const x1=x+dx*15,y1=y+dy*15
          r.stroke(x1,y1,x1-6*dx,y1,0xe4e9ff,.98,1.5)
          r.stroke(x1,y1,x1,y1-6*dy,0xe4e9ff,.98,1.5)
        }
      }
    }
  }
}
