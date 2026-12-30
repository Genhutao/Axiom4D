import { Camera4 } from './camera.js'
import { createSlicer4 } from './geometry.js'
import { transformPoints4 } from './math.js'
import { SoftwareRaster } from './raster.js'

// Vertices supplied by the slicer are in camera-space XYZ at a fixed W.
// Convert them to homogeneous clip coordinates with a conventional depth
// range, leaving the same packed buffer for WebGL and the software renderer.
class HardwareRaster {
  constructor(canvas,gl,modern) {
    this.canvas=canvas
    this.gl=gl
    this.modern=modern
    this.lost=false
    this.lose=e=>{e.preventDefault();this.lost=true}
    this.restore=()=>{this.init();this.lost=false}
    this.init()
    canvas.addEventListener('webglcontextlost',this.lose)
    canvas.addEventListener('webglcontextrestored',this.restore)
  }
  init() {
    const gl=this.gl,program=this.program=gl.createProgram()
    if(!gl.getParameter(gl.DEPTH_BITS)) {
      gl.deleteProgram(program)
      throw Error('SolidRenderer4 needs a canvas with a WebGL depth buffer')
    }
    const limit=gl.getParameter(gl.MAX_VERTEX_ATTRIBS)
    for(let i=0;i<limit;i++)gl.disableVertexAttribArray(i)
    gl.disable(gl.BLEND)
    // Keep a distinct clear value, even for fragments exactly on the far
    // plane of a 16-bit depth buffer. Equal-depth ties remain first-wins.
    gl.depthRange(0,1-1/65535)
    gl.clearDepth(1)
    function attach(type,source) {
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
        const msg=gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw Error(msg)
      }
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    attach(gl.VERTEX_SHADER,(this.modern?'#version 300 es\n#define attribute in\n#define varying out\n':'')+`
      attribute vec4 aClip;
      attribute vec3 aColor;
      varying lowp vec3 vColor;
      void main(){gl_Position=aClip;vColor=aColor;}`)
    attach(gl.FRAGMENT_SHADER,(this.modern?'#version 300 es\n#define varying in\nout lowp vec4 pixel;\n':'#define pixel gl_FragColor\n')+`
      varying lowp vec3 vColor;
      void main(){pixel=vec4(vColor,1.0);}`)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    this.vbo=gl.createBuffer()
    this.bytes=0
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vbo)
    for(const [name,size,offset] of [['aClip',4,0],['aColor',3,16]]) {
      const loc=gl.getAttribLocation(program,name)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,offset)
    }
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LESS)
    gl.clearColor(0,0,0,0)
  }
  begin(w,h) {
    if(this.lost)return
    const gl=this.gl
    gl.viewport(0,0,w,h)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  }
  draw(buffer,n) {
    if(this.lost||!n)return
    const gl=this.gl
    if(buffer.byteLength>this.bytes){
      this.bytes=buffer.byteLength
      gl.bufferData(gl.ARRAY_BUFFER,this.bytes,gl.DYNAMIC_DRAW)
    }
    if(this.modern)gl.bufferSubData(gl.ARRAY_BUFFER,0,buffer,0,n*7)
    else gl.bufferSubData(gl.ARRAY_BUFFER,0,buffer.subarray(0,n*7))
    gl.drawArrays(gl.TRIANGLES,0,n)
  }
  end(){}
  dispose() {
    this.gl.deleteBuffer(this.vbo)
    this.gl.deleteProgram(this.program)
    this.canvas.removeEventListener('webglcontextlost',this.lose)
    this.canvas.removeEventListener('webglcontextrestored',this.restore)
  }
}
const clamp=v=>Math.min(1,Math.max(0,v))
const zero=[0,0,0,0]
function bufferFor(n){return new Float64Array(2**Math.ceil(Math.log2(Math.max(4,n))))}

export class SolidRenderer4 {
  constructor(canvas,{backend='auto',maxPixelRatio=2,slice=0,far=1000,ambient=.22}={}) {
    this.canvas=canvas
    this.camera=new Camera4()
    this.slice=slice
    this.far=far
    this.ambient=ambient
    this.maxPixelRatio=maxPixelRatio
    this.stats={calls:0,meshes:0,vertices:0,triangles:0,lines:0,points:0}
    this._cache=new WeakMap()
    this._batch=new Float32Array(7*3*2048)
    this._world=bufferFor(64)
    this._visible=bufferFor(64)
    this._clipA=bufferFor(12)
    this._clipB=bufferFor(12)
    this._count=0
    if(typeof backend==='object'&&backend) {
      this.driver=backend
      this.backend='custom'
    } else {
      if(!['webgl2','webgl','auto','canvas'].includes(backend))throw RangeError('Unknown graphics backend')
      for(const name of ['webgl2','webgl']) {
        if(backend!==name&&backend!=='auto')continue
        let gl
        try {gl=canvas.getContext(name,{depth:true,stencil:false,alpha:true,antialias:true})} catch {continue}
        if(gl) {
          this.driver=new HardwareRaster(canvas,gl,name==='webgl2')
          this.backend=name==='webgl2'?'WebGL 2':'WebGL 1'
          break
        }
      }
      if(!this.driver) {
        this.driver=new SoftwareRaster(canvas)
        this.backend='Canvas 2D'
      }
    }
    this.resize(canvas.clientWidth||canvas.width||1,canvas.clientHeight||canvas.height||1)
  }

  resize(width,height,ratio=globalThis.devicePixelRatio||1) {
    if(![width,height,ratio,this.maxPixelRatio].every(n=>n>0&&Number.isFinite(n)))throw RangeError('Invalid canvas size')
    this.width=width;this.height=height
    this.pixelRatio=Math.min(this.maxPixelRatio,ratio,8192/Math.max(width,height))
    const w=Math.max(1,Math.round(width*this.pixelRatio)),h=Math.max(1,Math.round(height*this.pixelRatio))
    if(this.canvas.width!==w)this.canvas.width=w
    if(this.canvas.height!==h)this.canvas.height=h
    this.camera.update(width,height)
    return this
  }

  begin(camera=this.camera) {
    if(!Number.isFinite(this.slice)||!Number.isFinite(this.far)||this.far<=camera.near3)throw RangeError('Invalid depth range')
    this.camera=camera.update(this.width,this.height)
    this._count=0
    this.stats.calls=this.stats.meshes=this.stats.vertices=this.stats.triangles=0
    this.driver.begin(this.canvas.width,this.canvas.height)
    this._fx=2*camera.scale*camera.distance3/this.width
    this._fy=2*camera.scale*camera.distance3/this.height
    this._ox=2*camera.offsetX/this.width
    this._oy=-2*camera.offsetY/this.height
    this._az=(this.far+camera.near3)/(this.far-camera.near3)
    this._bz=-2*camera.near3*this.far/(this.far-camera.near3)
    return this
  }

  mesh(mesh,{matrix=null,position=zero,scale=1,color=0xa688ff,opacity=1}={}) {
    if(!(opacity>0)||scale===0)return this
    if(!Number.isFinite(scale))throw RangeError('Invalid scale')
    if(!mesh.cells)throw TypeError('SolidRenderer4 requires a convex polytope with 3D boundary cells')
    const {camera:c}=this
    const v=mesh.vertices,n=v.length
    if(n>this._world.length)this._world=bufferFor(n)
    const a=this._world
    if(matrix)transformPoints4(v,matrix,null,a)
    else a.set(v)
    const px=position[0]-c.position[0],py=position[1]-c.position[1]
    const pz=position[2]-c.position[2],pw=position[3]-c.position[3]
    for(let j=0;j<n;j+=4){
      a[j]=a[j]*scale+px;a[j+1]=a[j+1]*scale+py
      a[j+2]=a[j+2]*scale+pz;a[j+3]=a[j+3]*scale+pw
    }
    const transformed=a.subarray(0,n)
    if(c.view)transformPoints4(transformed,c.view,null,a)
    let slicer=this._cache.get(mesh)
    if(!slicer){slicer=createSlicer4(mesh);this._cache.set(mesh,slicer)}
    const part=slicer.slice(this.slice,transformed)
    this.stats.meshes++
    if(part.dimension<2)return this
    return this.section(part,color)
  }

  // Draw an already computed section. Its vertices must be in aligned XYZ
  // section coordinates, before the camera yaw/pitch and 3D projection.
  section(part,color=0xa688ff) {
    const c=this.camera,v=part.vertices,tri=part.triangles
    if(v.length%3||tri.length%3)throw RangeError('Expected XYZ vertices and triangle triples')
    if(v.length>this._visible.length)this._visible=bufferFor(v.length)
    const p=this._visible
    this.stats.vertices+=v.length/3
    for(let i=0;i<v.length;i+=3) {
      const x=v[i],y=v[i+1],z=v[i+2]
      p[i]=c.xx*x+c.xz*z
      p[i+1]=c.yx*x+c.yy*y+c.yz*z
      const depth=c.distance3-c.zx*x-c.zy*y-c.zz*z
      const eps=32*Number.EPSILON*Math.max(c.distance3,Math.abs(depth),c.near3)
      p[i+2]=Math.abs(depth-c.near3)<=eps?c.near3:Math.abs(depth-this.far)<=eps?this.far:depth
    }
    const n=v.length/3
    for(let j=0;j<tri.length;j+=3){
      const a=tri[j],b=tri[j+1],d=tri[j+2]
      if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(d)||
          a<0||a>=n||b<0||b>=n||d<0||d>=n)throw RangeError('Section index out of range')
      this._face(3*a,3*b,3*d,color)
    }
    return this
  }

  _face(i,j,k,color) {
    const p=this._visible,near=this.camera.near3,far=this.far
    if(Math.max(p[i+2],p[j+2],p[k+2])<near||Math.min(p[i+2],p[j+2],p[k+2])>far)return
    const ux=p[j]-p[i],uy=p[j+1]-p[i+1],uz=p[i+2]-p[j+2]
    const vx=p[k]-p[i],vy=p[k+1]-p[i+1],vz=p[i+2]-p[k+2]
    let x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx
    const length=Math.sqrt(x*x+y*y+z*z)
    if(!length)return
    x/=length;y/=length;z/=length
    const key=clamp(-.44*x+.73*y+.52*z),fill=clamp(.82*x+.12*y+.32*z)
    const rim=clamp(.74*x-.45*y-.45*z)
    const spec=Math.pow(clamp(-.25*x+.42*y+.872*z),22)
    const base=clamp(this.ambient)+key*.85
    const red=clamp((color>>16&255)*base/255+spec*.5+rim*.17+fill*.06)
    const green=clamp((color>>8&255)*base/255+spec*.6+rim*.09+fill*.39)
    const blue=clamp((color&255)*base/255+spec*.5+rim*.34+fill*.39)
    if(p[i+2]>=near&&p[j+2]>=near&&p[k+2]>=near&&p[i+2]<=far&&p[j+2]<=far&&p[k+2]<=far) {
      this._emit(p,i,j,k,red,green,blue)
      return
    }
    const a=this._clipA,b=this._clipB
    for(let u=0;u<3;u++){a[u]=p[i+u];a[3+u]=p[j+u];a[6+u]=p[k+u]}
    const count=clipDepth(b,a,clipDepth(a,b,3,near,1),far,-1)
    for(let u=2;u<count;u++)this._emit(a,0,(u-1)*3,u*3,red,green,blue)
  }

  _emit(p,i,j,k,r,g,b) {
    if(this._count+21>this._batch.length)this.flush()
    const data=this._batch
    for(let n=0;n<3;n++) {
      const v=n===0?i:n===1?j:k,w=p[v+2],q=this._count
      data[q]=this._fx*p[v]+w*this._ox
      data[q+1]=this._fy*p[v+1]+w*this._oy
      data[q+2]=Math.max(-w,Math.min(w,this._az*w+this._bz))
      data[q+3]=w
      data[q+4]=r;data[q+5]=g;data[q+6]=b
      this._count+=7
    }
    this.stats.triangles++
  }

  flush() {
    if(!this._count)return
    this.driver.draw(this._batch,this._count/7)
    this._count=0
    this.stats.calls++
  }

  end() {this.flush();this.driver.end();return this.stats}
  dispose(){this.driver.dispose();this._cache=new WeakMap()}
}

function clipDepth(src,dst,n,depth,sign) {
  if(!n)return 0
  let k=0,j=3*n-3,a=(src[j+2]-depth)*sign
  for(let i=0;i<n*3;i+=3) {
    const b=(src[i+2]-depth)*sign
    if((a<0)!==(b<0)) {
      const t=a/(a-b)
      dst[k++]=src[j]+(src[i]-src[j])*t
      dst[k++]=src[j+1]+(src[i+1]-src[j+1])*t
      dst[k++]=depth
    }
    if(b>=0) {dst[k++]=src[i];dst[k++]=src[i+1];dst[k++]=src[i+2]}
    j=i;a=b
  }
  return k/3
}
