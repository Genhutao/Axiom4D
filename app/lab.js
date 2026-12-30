import { Camera4, Random, mat4, rotation4, transformPoints4, PLANES4, mixColor,
  tesseract, simplex4, crossPolytope4, cell24, cell120, cell600, createSlicer4 } from '../engine/index.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const TAU = Math.PI*2
const rad = Math.PI/180
const clamp = (v,a,b) => Math.max(a,Math.min(b,v))
const wrap = a => (a%360+360)%360
const models = [
  ['超立方体','8-CELL',tesseract,1],['五胞体','5-CELL',simplex4,1.8],
  ['十六胞体','16-CELL',crossPolytope4,1.85],['二十四胞体','24-CELL',cell24,1.82],
  ['百二十胞体','120-CELL',cell120,1.72],['六百胞体','600-CELL',cell600,1.72]
]
const cache = new Map()
function model(i) {
  if(!cache.has(i)) cache.set(i,models[i][2](models[i][3]))
  return cache.get(i)
}

function initial() {
  return {version:1, model:0, angles:[349,25,7,19,352,5], yaw:.19, pitch:.08, zoom:1, mode:'perspective',
    distance:4.1, slice:0, speed:1, running:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    faces:true,points:true,grid:true,solid:true}
}

function thumbnail(i) {
  const xy=[], edges=[]
  function ring(n,r,offset=0) {
    const k=xy.length
    for(let j=0;j<n;j++) {
      const a=(j+offset)*TAU/n
      xy.push([24+r*Math.sin(a),22-r*Math.cos(a)])
      edges.push([k+j,k+(j+1)%n])
    }
  }
  if(i===0) {
    const cube=(k,r)=>{
      for(let j=0;j<6;j++) {
        edges.push([k+j,k+(j+1)%6])
        if(j%2===0) edges.push([k+j,k+6])
        xy.push([24+Math.sin(j*TAU/6)*r,22-Math.cos(j*TAU/6)*r])
      }
      xy.push([24,22])
    }
    cube(0,20);cube(7,10)
    for(let j=1;j<6;j+=2) edges.push([j,j+7])
  } else if(i===1) {
    ring(3,22);xy.push([24,40],[24,21])
    for(let j=0;j<3;j++) edges.push([j,3],[j,4])
    edges.push([3,4])
  } else {
    const n=[0,0,4,6,10,10][i]
    ring(n,20);ring(n,i===2?10:12,.5)
    for(let j=0;j<n;j++) edges.push([j,n+j],[j,n+(j+n-1)%n])
    if(i===2) edges.push([0,2],[1,3],[4,6],[5,7])
    if(i===3) for(let j=0;j<n;j++) edges.push([n+j,n+(j+2)%n])
    if(i===4) {
      ring(5,6,.25)
      for(let j=0;j<5;j++) edges.push([10+j*2,20+j])
    }
    if(i===5) for(let j=0;j<n;j++) edges.push([j,(j+3)%n],[n+j,n+(j+4)%n])
  }
  const path=edges.map(([a,b])=>'M'+xy[a].join(' ')+'L'+xy[b].join(' ')).join('')
  return '<svg viewBox="0 0 48 44" fill="none" stroke="currentColor" stroke-width="'+(i>3?.85:1.2)+'" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>'
}

function slider(parent,id,label,min,max,step,fn,unit='',digits=0) {
  const row=document.createElement('div')
  row.className='range'
  row.innerHTML='<label for="'+id+'" class="'+(unit?'':'long')+'">'+label+'</label><input id="'+id+'" data-axis="'+label+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"><output for="'+id+'"></output>'
  $(parent).append(row)
  const input=row.children[1],out=row.children[2]
  function set(v) {
    input.value=v
    input.style.setProperty('--pct', 100*(v-min)/(max-min)+'%')
    out.textContent=v.toFixed(digits)+unit
  }
  input.oninput=()=>{set(+input.value);fn(+input.value)}
  return set
}

// Precompute material detail in object coordinates. The lines lie on the
// original square faces. They move through the same two projections as edges.
function gridMesh(cube) {
  const v=[],edges=[]
  for(const [a,b,c,d] of cube.faces) {
    const p=cube.vertices
    // Only the two W caps, leaving the connecting faces translucent.
    if(p[4*a+3]!==p[4*b+3] || p[4*a+3]!==p[4*d+3]) continue
    for(let j=1;j<10;j++) {
      for(const [m,n,o,q] of [[a,b,d,c],[a,d,b,c]]) {
        const t=j*.1
        const first=v.length/4
        for(let k=0;k<4;k++) v.push(p[m*4+k]*(1-t)+p[n*4+k]*t)
        for(let k=0;k<4;k++) v.push(p[o*4+k]*(1-t)+p[q*4+k]*t)
        edges.push(first,first+1)
      }
    }
  }
  return {vertices:new Float64Array(v),edges}
}

export function sky(canvas,w,h,grid,game,ratio) {
  const ctx=canvas.getContext('2d',{alpha:false})
  canvas.width=Math.max(1,Math.round(w*ratio))
  canvas.height=Math.max(1,Math.round(h*ratio))
  ctx.setTransform(ratio,0,0,ratio,0,0)
  ctx.fillStyle='#080a12'
  ctx.fillRect(0,0,w,h)
  const light=(x,y,r,color)=>{
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color);g.addColorStop(1,'#080a1200')
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }
  light(.43*w,.43*h,.6*h,'#27205499')
  light(.62*w,.59*h,.53*h,'#102c4970')
  const random=new Random(3214)
  for(let i=0;i<w*h/1720;i++) {
    const x=random.next()*w,y=random.next()*h,r=.18+.85*random.next()**3
    ctx.beginPath()
    ctx.fillStyle=i%4?'#a7b8ff':'#fcfbff'
    ctx.globalAlpha=random.next()*.55+.09
    ctx.arc(x,y,r,0,TAU);ctx.fill()
  }
  ctx.globalAlpha=1
  if (!grid || game) return
  const cy=h*.49,cx=w/2
  const shade=ctx.createLinearGradient(0,cy,0,h)
  shade.addColorStop(0,'#767abd00')
  shade.addColorStop(.23,'#7474c314')
  shade.addColorStop(.65,'#757fdb32')
  shade.addColorStop(1,'#576ac222')
  ctx.strokeStyle=shade
  ctx.lineWidth=.8
  ctx.beginPath()
  const step=Math.max(38,h*.092)
  for(let i=-55;i<=55;i++) {
    ctx.moveTo(cx,cy);ctx.lineTo(cx+i*step,h)
  }
  for(let i=0;i<80;i++) {
    const y=cy+(h-cy)/(1+.14*i)
    ctx.moveTo(0,y);ctx.lineTo(w,y)
  }
  ctx.stroke()
  light(cx,h*.78,w*.27,'#31276c44')
}

export class Lab {
  constructor(invalidate) {
    this.invalidate=invalidate
    this.camera=new Camera4({distance3:10})
    this.matrix=mat4()
    this.radians=new Float64Array(6)
    this.details=gridMesh(model(0))
    this.s=initial()
    this.screenState=-1
    this.lastSync=-1
    this.sliders=PLANES4.map((axis,i)=>slider('angles','rotate-'+axis,axis,0,360,1,a=>{
      this.toggle(false)
      this.s.angles[i]=a
      invalidate()
    },'°'))
    this.distance=slider('perspective-opt','distance','W 视距',2.5,10,.1,a=>{this.s.distance=a;invalidate()},'',1)
    this.slice=slider('slice-opt','slice','W 坐标',-2,2,.01,a=>{this.s.slice=a;invalidate()},'',2)
    $('slice-opt').append($('solid-switch'))
    $('solid-switch').onclick=()=>{this.s.solid=!this.s.solid;this.sync()}
    this.cards=models.map(([label],i)=>{
      const el=document.createElement('button')
      el.innerHTML=thumbnail(i)+'<span>'+label+'</span>'
      el.onclick=()=>{this.s.model=i;this.sync()}
      $('models').append(el)
      return el
    })
    this.modes=document.querySelectorAll('[data-mode]')
    this.switches=document.querySelectorAll('[data-option]')
    for (const el of this.modes) el.onclick=()=>{this.s.mode=el.dataset.mode;this.sync()}
    for (const el of this.switches) el.onclick=()=>{const key=el.dataset.option;this.s[key]=!this.s[key];this.sync()}
    $('zero').onclick=()=>{this.s.angles.fill(0);this.toggle(false);this.sync()}
    $('speed').onchange=e=>{this.s.speed=+e.target.value;this.toggle(true)}
    $('play').onclick=()=>this.toggle()
    $('fit').onclick=()=>this.fit()
    $('reset').onclick=()=>{this.s=initial();this.sync()}
    $('minus').onclick=()=>this.zoom(1/1.15)
    $('plus').onclick=()=>this.zoom(1.15)
    $('scale').onclick=()=>this.zoom(1/this.s.zoom)
    this.sync()
  }

  toggle(run=!this.s.running) {
    this.s.running=run
    icon($('play'),run?'pause':'play')
    const label=run?'暂停旋转':'自动旋转'
    $('play').title=label+' (空格)'
    $('play').setAttribute('aria-label',label)
    this.invalidate()
  }

  fit() {
    this.s.yaw=.19;this.s.pitch=.08;this.s.zoom=1
    this.sync()
  }

  zoom(factor) {
    this.s.zoom=clamp(this.s.zoom*factor,.25,4)
    $('scale').textContent=Math.round(this.s.zoom*100)+'%'
    this.invalidate()
  }

  drag(dx,dy,four) {
    if(four) {
      this.toggle(false)
      this.s.angles[2]=wrap(this.s.angles[2]+dx*.4)
      this.s.angles[4]=wrap(this.s.angles[4]-dy*.4)
    } else {
      this.s.yaw=(this.s.yaw+dx*.007)%TAU
      this.s.pitch=clamp(this.s.pitch+dy*.007,-1.56,1.56)
    }
    this.invalidate()
  }

  sync() {
    const s=this.s
    if(this.screenState!==s.model) {
      this.mesh=model(s.model)
      this.slicer=createSlicer4(this.mesh)
      this.vertices=new Float64Array(this.mesh.vertices.length)
      this.screenState=s.model
      $('object-name').textContent=models[s.model][0]
      $('object-code').textContent=models[s.model][1]
      this.cards.forEach((el,i)=>el.setAttribute('aria-pressed',i===s.model))
    }
    const m=this.mesh
    $('topology').innerHTML=[m.vertices.length/4,m.edges.length/2,m.faces.length,m.cells.length].map((n,i)=>'<span><b>'+n+'</b>'+['顶点','棱','面','胞'][i]+'</span>').join('')
    this.distance(s.distance)
    this.slice(s.slice)
    this.syncAngles()
    for(const el of this.modes) {
      const active=s.mode===el.dataset.mode
      el.setAttribute('aria-pressed',active)
      $(el.dataset.mode+'-opt').hidden=!active
    }
    $('solid-switch').setAttribute('aria-pressed',s.solid)
    for(const el of this.switches) {
      el.setAttribute('aria-checked',s[el.dataset.option])
      el.disabled=s.mode==='slice'&&s.solid&&el.dataset.option!=='grid'
    }
    $('speed').value=s.speed
    this.toggle(s.running)
    this.zoom(1)
    this.invalidate()
  }

  syncAngles() { this.sliders.forEach((set,i)=>set(this.s.angles[i])) }

  import(data) {
    const s=initial(), bad=()=>{throw new Error('场景文件的格式或参数有误')}
    if(data?.version!==1 || !Array.isArray(data.angles) || data.angles.length!==6 ||
       !data.angles.every(x=>Number.isFinite(x)&&x>=0&&x<=360)) bad()
    for(const k of Object.keys(s)) {
      if(k==='solid'&&data[k]===undefined)continue
      if(typeof data[k]!==typeof s[k]) bad()
      s[k]=data[k]
    }
    if(!Number.isInteger(s.model)||!models[s.model]||!['slice','parallel','perspective'].includes(s.mode)||
       ![.25,.5,1,1.5,2,4].includes(s.speed)) bad()
    for(const [k,min,max] of [['distance',2.5,10],['slice',-2,2],['zoom',.25,4],['pitch',-1.56,1.56],['yaw',-TAU,TAU]]) {
      if(!(s[k]>=min&&s[k]<=max)) bad()
    }
    this.s=s;this.sync()
  }

  update(dt) {
    const {angles:a,speed,running}=this.s
    if(!running) return
    a[1]=wrap(a[1]+dt*speed*3.5)
    a[2]=wrap(a[2]+dt*speed*4.6)
    a[4]=wrap(a[4]+dt*speed*2.9)
  }

  render(r,now) {
    const {s,camera:c,mesh:m,matrix}=this
    if(now-this.lastSync>80||!s.running) {this.syncAngles();this.lastSync=now}
    for(let i=0;i<6;i++) this.radians[i]=s.angles[i]*rad
    rotation4(this.radians,matrix)
    c.yaw=s.yaw;c.pitch=s.pitch;c.distance4=s.distance
    c.orthographic=s.mode!=='perspective'
    const compact=r.width<570
    c.offsetY=compact?6:-r.height*.032
    c.zoom=s.zoom*(compact?.71:.715)*(c.orthographic?1.14:1)
    // Reserve room for the overlay even for an asymmetric perspective
    // silhouette. Keep the origin fixed during user-controlled zoom.
    c.offsetX=0
    if(!c.orthographic) {
      transformPoints4(m.vertices,matrix,null,this.vertices)
      c.update(r.width,r.height)
      const p=c._temp
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
      for(let j=0;j<this.vertices.length;j+=4) {
        const v=this.vertices
        c.toClip(v[j],v[j+1],v[j+2],v[j+3],p)
        const x=p[0]/p[2], y=p[1]/p[2]
        minX=Math.min(minX,x);maxX=Math.max(maxX,x)
        minY=Math.min(minY,y);maxY=Math.max(maxY,y)
      }
      const fit=Math.min(1,(r.height-(compact?151:185))*s.zoom/(maxY-minY),.92*r.width*s.zoom/(maxX-minX))
      const k=Math.max(.45,fit)
      c.zoom*=k
      c.offsetX=-(minX+maxX)*.4*k
      c.offsetY-=(minY+maxY)*.42*k
    }
    r.begin(c)
    $('empty').hidden=true
    if(s.mode==='slice') {
      transformPoints4(m.vertices,matrix,null,this.vertices)
      const section=this.slicer.slice(s.slice,this.vertices)
      $('empty').hidden=section.dimension>=(s.solid?2:0)
      const dense=section.vertices.length>180
      if(s.solid)r.section(section,0xad8bff)
      else r.mesh(section,{lineWidth:dense?1.2:2,glow:dense?3:10,
        vertexColor:(i,w,p,q)=>mixColor(0x8a72ff,0x62edff,.53+.3*p[q+1]-.2*p[q]),
        pointSize:s.points?(dense?4:8):0,highlight:true,faceOpacity:s.faces?.16:0})
    } else {
      const dense=s.model>3
      const vertexColor=(i,w,p,q)=>{
        const u=clamp(.5+.37*w+.09*p[q]-.08*p[q+1],0,1)
        return u<.5?mixColor(0x51f3ff,0x7797ff,u*2):mixColor(0x7797ff,0xc68aff,2*u-1)
      }
      if (s.faces && s.model===0) {
        r.mesh(this.details,{matrix,vertexColor,lineWidth:.72,lineOpacity:.17,faceOpacity:0})
      }
      const opts={matrix,vertexColor,faceOpacity:s.faces?(dense?.016:(s.model===3?.034:.076)):0,
        lineWidth:dense?1.05:s.model===3?1.45:2,glow:dense?1:s.model===3?4:10,
        lineOpacity:dense?.61:.97,pointSize:s.points?(dense?3:s.model===3?6.2:9):0,highlight:true}
      r.mesh(m,opts)
      if(!dense&&s.model!==3) {
        for(let i=0;i<m.edges.length;i+=2) {
          const a=m.edges[i]*2,b=m.edges[i+1]*2
          r.stroke(r.screen[a],r.screen[a+1],r.screen[b],r.screen[b+1],0xeef6ff,.46,.75)
        }
      }
    }
    r.end()
    this.axes()
  }

  axes() {
    const ctx=$('gizmo').getContext('2d'), c=this.camera, m=this.matrix
    ctx.setTransform(2,0,0,2,0,0)
    ctx.clearRect(0,0,118,118)
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px Consolas,monospace'
    const colors=['#ff7585','#64e6bb','#62aaff','#bb8eff']
    for(let i=0;i<4;i++) {
      const j=i*4,x=m[j],y=m[j+1],z=m[j+2],w=m[j+3]
      let dx=c.xx*x+c.xz*z-.64*w,dy=-(c.yx*x+c.yy*y+c.yz*z)+.62*w
      const d=Math.max(.45,Math.hypot(dx,dy))
      dx/=d;dy/=d
      const px=59+dx*32,py=59+dy*32
      ctx.strokeStyle=ctx.fillStyle=colors[i]
      ctx.beginPath();ctx.moveTo(59,59);ctx.lineTo(px,py);ctx.lineWidth=1.55;ctx.stroke()
      ctx.beginPath();ctx.arc(px,py,3,0,TAU);ctx.fill()
      ctx.fillText('XYZW'[i],59+dx*45,59+dy*45)
    }
    ctx.fillStyle='#e3e6fa';ctx.beginPath();ctx.arc(59,59,3.4,0,TAU);ctx.fill()
  }
}
