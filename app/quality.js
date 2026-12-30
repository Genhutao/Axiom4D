// Hysteresis avoids reallocating the framebuffer during small fluctuations.
// Only render resolution changes. Simulation rate and geometry stay intact.
export class ResolutionPolicy {
  constructor(dynamic=true) {
    this.dynamic=dynamic
    this.level=0
    this.reset()
  }
  get ratio(){return [1,.85,.72,.6][this.level]}
  reset() {
    this.frames=0
    this.seconds=0
    this.slow=0
    this.good=0
  }
  sample(seconds,active) {
    if(!this.dynamic)return false
    if(!active) {
      const changed=this.level!==0
      this.level=0
      this.reset()
      return changed
    }
    if(!Number.isFinite(seconds)||seconds<=0||seconds>.3)return false
    this.seconds+=seconds
    this.frames++
    if(seconds>1/33)this.slow++
    if(this.seconds<1||this.frames<8)return false
    const low=this.slow>=this.frames*.6
    const fast=this.slow<=this.frames*.04&&this.frames/this.seconds>54
    const prior=this.level
    if(low&&this.level<3)this.level++
    this.good=fast?this.good+1:0
    if(this.good>=6&&this.level>0){this.level--;this.good=0}
    this.frames=this.seconds=this.slow=0
    return this.level!==prior
  }
}
