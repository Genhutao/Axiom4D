import { Stage4 } from '../engine/scene.js'

export const shapes={
  tesseract:'超立方体',simplex4:'五胞体',crossPolytope4:'十六胞体',cell24:'二十四胞体',
  cell120:'百二十胞体',cell600:'六百胞体',box4:'超长方体'
}
export const palette=[0x9c89ff,0x60e4ee,0xfaca79,0xf28ca8,0x73e6b3,0x749bff]
export function demoStage() {
  return {
    camera:{yaw:.25,pitch:-.19,zoom:.78,distance4:5.4,distance3:10},
    gravity:[0,-2.7,0,0],
    objects:[
      {id:'中央晶体',mesh:'cell24',position:[0,.41,0,0],rotation:[.18,.6,.8,.47,.1,.3],scale:.89,
        spin:[0,.21,.38,0,.19,0],color:palette[0],lineWidth:1.6,glow:6,pointSize:5,faceOpacity:.04,body:{mass:1,restitution:.95}},
      {id:'浮岛 A',mesh:'tesseract',position:[-1.58,.15,0,.36],rotation:[.1,.4,.2,.17,0,.1],scale:.41,
        spin:[0,.28,.56,0,.75,0],color:palette[1],lineWidth:1.9,glow:7,pointSize:5.5,body:{mass:.85,restitution:.92}},
      {id:'浮岛 B',mesh:'crossPolytope4',position:[1.63,.36,.52,.4],rotation:[0,.2,.36,.42,.15,.33],scale:.65,
        spin:[.3,0,-.53,0,.41,.13],color:palette[2],lineWidth:1.9,glow:7,pointSize:5.5,body:{mass:1.1,restitution:.9}},
      {id:'基座',mesh:'box4',halfExtents:[2.45,.075,1.4,.9],position:[0,-1.3,0,0],
        color:0x788cd4,opacity:.54,faceOpacity:.03,lineWidth:1.1,body:{mass:0,restitution:.98}}
    ]
  }
}

// All edits are transactions. Simulate a disposable copy for play mode, leaving
// the authoritative edit state and undo chain intact, even after collisions.
export class StudioDocument {
  constructor(data=demoStage()) {
    this.base=new Stage4(data)
    this.preview=null
    this.paused=false
    this.selected=this.base[Symbol.iterator]().next().value?.id??null
    this.undoStack=[]
    this.redoStack=[]
    this.pending=null
  }
  get stage(){return this.preview||this.base}
  get current(){return this.stage.get(this.selected)}
  get running(){return !!this.preview&&!this.paused}
  snapshot(){return {data:JSON.stringify(this.base),selected:this.selected}}
  play() {
    if(!this.preview)this.preview=Stage4.fromJSON(this.base.toJSON())
    this.paused=false
  }
  stop() {
    this.preview?.dispose()
    this.preview=null
    this.paused=false
  }
  step(dt){if(this.running)this.preview.step(dt)}
  replace(data,selected) {
    const next=Stage4.fromJSON(data)
    this.stop()
    this.base.dispose()
    this.base=next
    this.selected=next.get(selected)?selected:next[Symbol.iterator]().next().value?.id??null
  }
  push(entry) {
    this.undoStack.push(entry)
    // Bound history by both transaction count and serialized size.
    let total=0
    for(let i=this.undoStack.length-1;i>=0;i--) {
      total+=this.undoStack[i].data.length
      if(total>12*1024*1024 || this.undoStack.length-i>64) {
        this.undoStack.splice(0,i+1);break
      }
    }
    this.redoStack.length=0
  }
  load(data,selected) {
    const before=this.snapshot()
    this.replace(data,selected)
    this.push(before)
  }
  edit(fn) {
    if(this.preview)throw Error('请先停止试运行')
    const data=this.base.toJSON()
    const index=data.objects.findIndex(o=>o.id===this.selected)
    const selected=fn(data.objects[index],data,index)??this.selected
    this.load(data,selected)
  }
  setBody(type) {
    this.edit(object=>{
      if(type==='off') {object.body=null;return}
      if(!/^(dynamic|static|kinematic)-(sphere|box|obb)$/.test(type)) throw Error('无效的碰撞体类型')
      const [mode,shape]=type.split('-')
      // Shape changes should not discard motion, collision filters or material
      // parameters. Stage4 derives a new size only when the old one is incompatible.
      const body=object.body??{restitution:.84,friction:.2}
      if(shape==='sphere')delete body.halfExtents
      else delete body.radius
      body.shape=shape
      body.mass=mode==='dynamic'?(body.mass||1):0
      body.kinematic=mode==='kinematic'
      object.body=body
    })
  }
  // During a drag, mutate only the live transform. Coalesce the entire
  // gesture into a single history entry on release.
  beginDrag() {
    if(!this.preview&&this.current)this.pending=this.snapshot()
  }
  endDrag(cancel=false) {
    const old=this.pending
    if(!old)return
    this.pending=null
    if(cancel)this.replace(old.data,old.selected)
    else if(old.data!==JSON.stringify(this.base))this.push(old)
  }
  history(redo=false) {
    if(this.preview)return false
    const src=redo?this.redoStack:this.undoStack, dest=redo?this.undoStack:this.redoStack
    if(!src.length)return false
    const target=src.pop()
    dest.push(this.snapshot())
    this.replace(target.data,target.selected)
    return true
  }
  name(prefix) {
    let n=1
    while(this.base.get(prefix+' '+n))n++
    return prefix+' '+n
  }
  add(mesh) {
    const id=this.name(shapes[mesh])
    this.edit((_,data)=>{
      const n=data.objects.length
      data.objects.push({id,mesh,color:palette[n%palette.length],scale:.5,
        position:[(n%3-1)*.8,.85,(n%2-.5)*.65,0],rotation:[.1,.29,.15,.3,.15,.1],
        spin:[0,0,.5,0,.21,0],lineWidth:1.55,pointSize:3,glow:3,faceOpacity:.04})
      return id
    })
  }
  duplicate() {
    const id=this.name(this.selected.slice(0,83)+' 副本')
    this.edit((o,data)=>{
      const clone=JSON.parse(JSON.stringify(o))
      clone.id=id
      clone.position[0]+=.4;clone.position[1]+=.2
      clone.previousPosition=clone.position.slice()
      data.objects.push(clone)
      return id
    })
  }
  remove() {
    this.edit((o,data,i)=>{
      if(!o)throw Error('未选择物体')
      data.objects.splice(i,1)
      return data.objects[i]?.id||data.objects[i-1]?.id
    })
  }
}
