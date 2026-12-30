// A minimal Stage4 scene. Read it as an ordinary ES module, or open the
// prebuilt starter.html directly. There are no assets or network requests.
import { GameLoop, Renderer4, Stage4 } from '../engine/index.js'

document.body.style.cssText='margin:0;background:#090b15;color:#e1dbff;font:15px system-ui;overflow:hidden'
const canvas=document.createElement('canvas')
canvas.style.cssText='display:block;width:100vw;height:100vh;touch-action:none'
const label=document.createElement('div')
label.style.cssText='position:fixed;top:26px;left:30px;pointer-events:none'
label.textContent='Axiom 4D  /  W 轴往返 · 点击暂停'
document.body.append(canvas,label)
const renderer=new Renderer4(canvas)
const stage=new Stage4({
  camera:{yaw:.46,pitch:-.35,zoom:.76,distance4:4.5},
  objects:[
    {id:'core',mesh:'cell24',scale:.92,color:0x70ddff,glow:5,pointSize:4,
      spin:[.12,.3,.23,.18,.32,.15],body:{shape:'sphere',radius:.85,velocity:[0,0,0,1.5],restitution:1}},
    ...[-1,1].map(side=>({
      id:'boundary '+side,mesh:'box4',position:[0,0,0,side*2],halfExtents:[1.25,1.25,1.25,.04],
      color:0xb18cff,opacity:.28,faceOpacity:.018,body:{mass:0,restitution:1}
    }))
  ]
})
const loop=new GameLoop({
  hz:120,update:dt=>stage.step(dt),
  render:alpha=>stage.render(renderer,stage.camera,alpha)
})
function resize(){
  renderer.resize(innerWidth,innerHeight)
  stage.render(renderer)
}
addEventListener('resize',resize)
canvas.addEventListener('pointerdown',()=>{
  if(loop.running)loop.pause()
  else loop.resume()
  label.textContent='Axiom 4D  /  W 轴往返 · 点击'+(loop.running?'暂停':'继续')
})
resize()
loop.start()
