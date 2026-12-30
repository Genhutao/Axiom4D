import { Input } from '../engine/input.js'
import { Replay4 } from '../engine/replay.js'

const actions=['right','left','up','down','higher','lower']
const sample = () => new Input({target:null,element:null})
const clamp=v=>Math.max(-1,Math.min(1,v))

// The recording is deliberately restricted to the six gameplay actions.
// No system key names, text, timestamps, or pointer coordinates are retained.
export class FlightRecording {
  constructor(){
    this.input=sample()
    this.tape=null
    this.playback=null
  }
  get playing(){return !!this.playback}
  get length(){return this.tape?.length??0}
  start(){
    this.playback=null
    this.tape=new Replay4({hz:120})
    this.input.reset()
  }
  record({x,y,shift}){
    if(!this.tape||this.playing)return
    const input=this.input
    input.set('right',x).set('left',-x).set('up',y).set('down',-y)
    input.set('higher',shift).set('lower',-shift)
    this.tape.record(input.poll())
  }
  read(){
    if(!this.playback?.play(this.input))return null
    return {x:clamp(this.input.axis('left','right')),y:clamp(this.input.axis('down','up')),
      shift:Math.sign(this.input.axis('lower','higher'))}
  }
  replay(){
    if(!this.tape?.length)return false
    this.input.reset()
    this.playback=this.tape.seek(0)
    return true
  }
  finish(){this.playback=null}
  takeOver(){
    if(!this.playback)return
    const data=this.playback.toJSON()
    let left=this.playback.position
    const prefix=[]
    for(const run of data.runs) {
      if(!left)break
      const count=Math.min(left,run.count)
      prefix.push({count,frame:run.frame})
      left-=count
    }
    data.runs=prefix
    this.tape=Replay4.fromJSON(data)
    this.playback=null
    this.input.reset()
  }
  export(){
    if(!this.tape?.length)throw Error('Empty flight recording')
    return JSON.stringify(this.tape)
  }
  load(text) {
    if(text.length>4*1024*1024)throw RangeError('Flight recording too large')
    const data=JSON.parse(text)
    if(data?.hz!==120||!Array.isArray(data.runs)||data.runs.length>6480)throw Error('Invalid flight recording')
    const tape=Replay4.fromJSON(data)
    if(!tape.length||tape.length>6480)throw RangeError('Invalid duration')
    for(const {frame:f} of data.runs) {
      if(!f.values.every(([k])=>actions.includes(k))||!f.pressed.every(k=>actions.includes(k))||
        !f.released.every(k=>actions.includes(k))||Object.values(f.pointer).some(x=>x!==0))
        throw Error('Unsupported flight action')
    }
    this.tape=tape
    this.playback=null
  }
}
