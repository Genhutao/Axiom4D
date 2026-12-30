import {test} from 'node:test'
import assert from 'node:assert/strict'
import {StudioDocument} from '../app/document.js'
import {Studio} from '../app/studio.js'
import {SolidRenderer4} from '../engine/solid.js'

test('preview cannot leak simulation state into source, undo or camera',()=>{
  const d=new StudioDocument(),before=d.snapshot()
  d.play()
  for(let i=0;i<350;i++)d.step(1/120)
  assert.ok(d.stage.tick===350)
  assert.notEqual(JSON.stringify(d.stage),before.data)
  assert.throws(()=>d.remove())
  d.paused=true;d.step(1/120)
  assert.equal(d.stage.tick,350)
  d.stop()
  assert.deepEqual(d.snapshot(),before)
})
test('edits, renamed clones and a drag are each one reversible transaction',()=>{
  const d=new StudioDocument({})
  d.add('cell24')
  const a=d.snapshot()
  d.duplicate()
  const b=d.snapshot()
  d.beginDrag()
  for(let i=0;i<240;i++) d.current.transform.teleport([1,2,3,i*.003])
  d.endDrag()
  assert.equal(d.undoStack.length,3)
  assert.ok(d.history());assert.deepEqual(d.snapshot(),b)
  d.history();assert.deepEqual(d.snapshot(),a)
  d.history(true);assert.deepEqual(d.snapshot(),b)
  d.remove();d.remove()
  assert.equal(d.selected,null)
  assert.equal(d.base.size,0)
  assert.equal(d.history(true),false)
  d.history()
  assert.deepEqual(d.snapshot(),a)
})
test('invalid imported data and duplicate identifiers leave the active scene untouched',()=>{
  const d=new StudioDocument(),before=d.snapshot()
  assert.throws(()=>d.edit((o,data)=>{o.id=data.objects[1].id}))
  assert.throws(()=>d.load({objects:[{id:'oops',mesh:'invalid'}]}))
  assert.deepEqual(before,d.snapshot())
  assert.equal(d.history(),false)
})

test('changing a collider preserves authored physics values, incompatible dimensions are recomputed',()=>{
  const d=new StudioDocument({objects:[{id:'pilot',scale:.25,body:{
    shape:'sphere',radius:.19,mass:3,velocity:[4,0,0,1],force:[0,1,0,0],
    damping:.3,gravityScale:.25,sensor:true,group:7,mask:4,ccd:false,restitution:.95,friction:.7
  }}]})
  const old=d.base.toJSON().objects[0].body
  d.setBody('dynamic-box')
  const expected={...old,shape:'box',halfExtents:[.25,.25,.25,.25]}
  delete expected.radius
  assert.deepEqual(d.base.toJSON().objects[0].body,expected)
  assert.equal(d.history(),true)
  assert.deepEqual(d.base.toJSON().objects[0].body,old)
  const before=d.snapshot()
  assert.throws(()=>d.setBody('bogus-obb'))
  assert.deepEqual(d.snapshot(),before)
})

test('editor switches among oriented, axis-aligned, static and kinematic bodies',()=>{
  const d=new StudioDocument({objects:[{id:'motor',body:{
    kinematic:true,shape:'box',halfExtents:[.2,.3,.4,.5],velocity:[1,0,0,0]
  }}]})
  d.setBody('kinematic-obb')
  assert.equal(d.current.body.mass,0)
  assert.equal(d.current.body.kinematic,true)
  assert.equal(d.current.body.shape,'obb')
  assert.deepEqual(Array.from(d.current.body.halfExtents),[.2,.3,.4,.5])
  d.play()
  d.step(.25)
  assert.equal(d.current.transform.position[0],.25)
  d.stop()
  d.setBody('static-obb')
  assert.equal(d.current.body.kinematic,false)
  assert.equal(d.current.body.mass,0)
  d.setBody('dynamic-sphere')
  assert.ok(d.current.body.mass>0)
  assert.equal(d.current.body.radius,2)
  d.setBody('off')
  assert.equal(d.current.body,null)
})

test('an out-of-range simulation tick returns to the unchanged edit state',()=>{
  const d=new StudioDocument({tick:Number.MAX_SAFE_INTEGER,objects:[{id:'limit'}]})
  const changes=[]
  const studio=Object.assign(Object.create(Studio.prototype),{
    d,sync(){changes.push('sync')},toast(){changes.push('toast')}
  })
  d.play()
  studio.update(1/120)
  studio.update(1/120)
  assert.equal(d.preview,null)
  assert.equal(d.base.tick,Number.MAX_SAFE_INTEGER)
  assert.equal(d.base.time,0)
  assert.deepEqual(changes,['sync','toast'])
  d.load({objects:[{id:'next'}]})
  d.play()
  studio.update(1/120)
  assert.equal(d.stage.tick,1)
})

test('solid preview handles a distant camera, restores shared depth limits and updates the inspector',t=>{
  const old=globalThis.document
  t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old})
  const fields={}
  for(const id of ['position','rotation','velocity']) {
    fields[id]={children:Array.from({length:6},()=>({lastElementChild:{}}))}
  }
  globalThis.document={getElementById:id=>fields[id]??(fields[id]={})}
  const d=new StudioDocument({
    camera:{near3:1000,distance3:2000},
    gravity:[0,-2,0,0],
    objects:[{id:'far',body:{velocity:[1,0,0,0]},spin:[0,0,Math.PI,0,0,0]}]
  })
  const studio=Object.assign(Object.create(Studio.prototype),{
    d,solid:true,depth:0,lastRender:0,
    toast(){assert.fail('Valid camera should render without a recovery notification')}
  })
  const renderer=new SolidRenderer4({width:800,height:600},{backend:{
    begin(){},draw(){},end(){}
  }})
  d.play()
  d.step(.25)
  studio.render(renderer,200)
  assert.ok(renderer.stats.triangles>0)
  assert.equal(renderer.far,1000)
  assert.equal(fields.position.children[0].lastElementChild.value,.25)
  assert.equal(fields.position.children[1].lastElementChild.value,-.125)
  assert.equal(fields.velocity.children[1].lastElementChild.value,-.5)
  assert.equal(fields.rotation.children[2].lastElementChild.value,45)
  assert.equal(d.base.get('far').transform.position[0],0)
})

test('a solid driver failure schedules a clean projection redraw instead of stopping the host loop',async()=>{
  const d=new StudioDocument()
  let invalidate=0,reported=false
  const studio=Object.assign(Object.create(Studio.prototype),{
    d,solid:true,depth:0,setSolid(v){this.solid=v},
    invalidate(){invalidate++},toast(){reported=true}
  })
  const driver={far:1000,begin(){throw Error('driver failed')}}
  studio.render(driver,0)
  await Promise.resolve()
  assert.equal(studio.solid,false)
  assert.equal(driver.far,1000)
  assert.equal(invalidate,1)
  assert.equal(reported,true)
})
