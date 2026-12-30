import { Camera4, clipSegment } from './camera.js'
import { createBackend } from './backends.js'
import { transformPoints4 } from './math.js'

const origin = new Float64Array(4)
const defaults = Object.freeze({})
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x
export function mixColor(a, b, t) {
  t = sat(t)
  const r = (a >> 16 & 255) * (1-t) + (b >> 16 & 255) * t
  const g = (a >> 8 & 255) * (1-t) + (b >> 8 & 255) * t
  const blue = (a & 255) * (1-t) + (b & 255) * t
  return ((r + .5) << 16) | ((g + .5) << 8) | ((blue + .5) | 0)
}

// Evaluate the depth on the actual clipping plane. Directly subtracting two
// extremely large, nearly equal denominators can place a visible endpoint at 0.
function depthAt(camera, src, i, j, left, right, plane) {
  if (plane < 0) return left === 1 ? src[i+2] : src[j+2]
  if (plane === 1) return camera.near3 * (src[i+3] * left + src[j+3] * right)
  const a = src[i+2] - camera.distance3 * src[i+3]
  const b = src[j+2] - camera.distance3 * src[j+3]
  return camera.distance3 * camera.near4 + a * left + b * right
}

function faceVertex(dst, k, src, i, color) {
  for (let j = 0; j < 4; j++) dst[k+j] = src[i+j]
  dst[k+4] = color >> 16 & 255
  dst[k+5] = color >> 8 & 255
  dst[k+6] = color & 255
}

function faceColor(src, k) {
  return (Math.round(src[k+4]) << 16) | (Math.round(src[k+5]) << 8) | Math.round(src[k+6])
}

function validIndex(i, count) {
  return (i >>> 0) === i && i < count
}

// Keep huge projected coordinates out of GPU float32 buffers. A triangle
// clipped to a rectangle has at most seven vertices. Allocate this separate
// scratch pair lazily, since near-clipped polygons may still use polyA/B.
function largeTriangle(renderer, x, y, x2, y2, x3, y3, color, opacity, color2, color3) {
  let a = renderer._rectA ?? (renderer._rectA = new Float64Array(49))
  let b = renderer._rectB ?? (renderer._rectB = new Float64Array(49))
  const initial = [x, y, 1, 1, x2, y2, 1, 1, x3, y3, 1, 1]
  faceVertex(a, 0, initial, 0, color)
  faceVertex(a, 7, initial, 4, color2)
  faceVertex(a, 14, initial, 8, color3)
  let size = 21
  for (let side = 0; side < 4; side++) {
    const axis = side >> 1, other = 1 - axis
    const edge = side === 1 ? renderer.width : side === 3 ? renderer.height : 0
    const sign = side & 1 ? -1 : 1
    let prev = size - 7, n = 0
    let da = sign * (a[prev+axis] - edge)
    for (let i = 0; i < size; i += 7) {
      const db = sign * (a[i+axis] - edge)
      if (da < 0 && db > 0 || da > 0 && db < 0) {
        const magnitude = Math.max(Math.abs(da), Math.abs(db))
        const u = da / magnitude, v = db / magnitude
        const right = u / (u - v), left = v / (v - u)
        b[n+axis] = edge
        b[n+other] = a[prev+other] * left + a[i+other] * right
        for (let k = 4; k < 7; k++) b[n+k] = a[prev+k] * left + a[i+k] * right
        n += 7
      }
      if (db >= 0) for (let k = 0; k < 7; k++) b[n++] = a[i+k]
      da = db
      prev = i
    }
    if (n < 21) return
    const swap = a; a = b; b = swap
    size = n
  }
  for (let i = 14; i < size; i += 7) {
    renderer.driver.triangle(a[0], a[1], a[i-7], a[i-6], a[i], a[i+1],
      faceColor(a, 0), sat(opacity), faceColor(a, i-7), faceColor(a, i))
    renderer.stats.triangles++
  }
}

// Sutherland-Hodgman against 4D and 3D near planes before the final divide.
// Carry each RGB channel unrounded until both clipping passes are complete.
function clipPolygon(camera, src, dst, size, plane) {
  let n = 0, prev = (size - 1)*7
  let a = plane ? camera._gap3(src[prev+2], src[prev+3]) : camera._gap4(src[prev+3])
  for (let i = 0; i < size*7; i += 7) {
    const b = plane ? camera._gap3(src[i+2], src[i+3]) : camera._gap4(src[i+3])
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
    // A vertex exactly on a plane is emitted by the ordinary inside case.
    if (a < 0 && b > 0 || a > 0 && b < 0) {
      const scale = Number.isFinite(a - b) ? 1 : .5
      const aa = a * scale, bb = b * scale
      const right = aa / (aa - bb), left = bb / (bb - aa)
      dst[n] = src[prev] * left + src[i] * right
      dst[n+1] = src[prev+1] * left + src[i+1] * right
      dst[n+2] = depthAt(camera, src, prev, i, left, right, plane)
      dst[n+3] = plane ? src[prev+3] * left + src[i+3] * right : camera.near4
      for (let k = 4; k < 7; k++) dst[n+k] = src[prev+k] * left + src[i+k] * right
      n += 7
    }
    if (b >= 0) for (let k = 0; k < 7; k++) dst[n++] = src[i+k]
    prev = i; a = b
  }
  return n / 7
}

/**
 * Immediate-mode 4D renderer for translucent geometry, wireframes and sections.
 * Draw in painter's order, back to front. Buffers are reused after each mesh.
 */
export class Renderer4 {
  constructor(canvas, {backend = 'auto', maxPixelRatio = 2, contextAttributes} = {}) {
    this.canvas = canvas
    this.driver = typeof backend === 'string' ? createBackend(canvas, backend, contextAttributes) : backend
    this.backend = this.driver.name
    this.maxPixelRatio = maxPixelRatio
    this.camera = new Camera4()
    this.stats = { calls:0, meshes:0, vertices:0, lines:0, triangles:0, points:0 }
    this.interval = new Float64Array(2)
    this._weights = new Float64Array(4)
    this.polyA = new Float64Array(35)
    this.polyB = new Float64Array(35)
    this._pair = new Float64Array(8)
    this._allocate(32)
    this.resize(canvas.clientWidth || canvas.width || 1, canvas.clientHeight || canvas.height || 1)
  }

  _allocate(n) {
    const capacity = 2 ** Math.ceil(Math.log2(n))
    this.world = new Float64Array(capacity*4)
    this.clip = new Float64Array(capacity*4)
    this.screen = new Float64Array(capacity*2)
    this.colors = new Uint32Array(capacity)
    this.valid = new Uint8Array(capacity)
  }

  resize(width, height, pixelRatio = globalThis.devicePixelRatio || 1) {
    if (![width,height,pixelRatio,this.maxPixelRatio].every(v => Number.isFinite(v) && v>0)) {
      throw new RangeError('Expected finite, positive canvas dimensions')
    }
    this.width = width
    this.height = height
    this.pixelRatio = Math.min(this.maxPixelRatio, pixelRatio, 8192 / Math.max(width, height))
    const pw = Math.max(1, Math.round(width * this.pixelRatio))
    const ph = Math.max(1, Math.round(height * this.pixelRatio))
    if (this.canvas.width !== pw) this.canvas.width = pw
    if (this.canvas.height !== ph) this.canvas.height = ph
    this.camera.update(width,height)
    return this
  }

  begin(camera = this.camera) {
    const s = this.stats
    s.meshes = s.vertices = s.lines = s.triangles = s.points = s.calls = 0
    this.camera = camera.update(this.width, this.height)
    this.driver.begin(this.width, this.height, this.pixelRatio)
    return this
  }

  end() {
    this.driver.flush()
    this.stats.calls = this.driver.calls
    return this.stats
  }

  // Pixel-space calls intentionally share the same batch with world geometry.
  stroke(x, y, x2, y2, color, opacity=1, width=1, glow=0, color2=color) {
    const pad = width + glow + 1
    if (!(opacity>0 && width>0 && Number.isFinite(x+y+x2+y2+pad)) ||
        Math.max(x,x2)<-pad || Math.min(x,x2)>this.width+pad ||
        Math.max(y,y2)<-pad || Math.min(y,y2)>this.height+pad) return
    // Trim extreme projections so mediump shaders remain well-conditioned.
    if (Math.max(Math.abs(x),Math.abs(x2),Math.abs(y),Math.abs(y2)) > 8192) {
      // Work on the major axis in pixel units. When |x| is very large the
      // two clipping parameters can both round to .5, collapsing a long line.
      const flip = Math.abs(y2 - y) > Math.abs(x2 - x)
      const u = flip ? y : x, v = flip ? x : y, end = flip ? y2 : x2, other = flip ? x2 : y2
      const delta = end - u
      if (delta !== 0) {
        const slope = (other - v) / delta
        const intercept = Math.abs(u) < Math.abs(end) ? v - slope * u : other - slope * end
        let lo = Math.max(-pad, Math.min(u, end))
        let hi = Math.min((flip ? this.height : this.width) + pad, Math.max(u, end))
        if (slope !== 0) {
          const a = (-pad - intercept) / slope
          const b = ((flip ? this.width : this.height) + pad - intercept) / slope
          lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b))
        }
        if (!(lo <= hi)) return
        const a = delta > 0 ? lo : hi, b = delta > 0 ? hi : lo
        const c = color
        color = mixColor(c, color2, (a - u) / delta)
        color2 = mixColor(c, color2, (b - u) / delta)
        if (flip) { y = a; y2 = b; x = slope * a + intercept; x2 = slope * b + intercept }
        else { x = a; x2 = b; y = slope * a + intercept; y2 = slope * b + intercept }
        if (!Number.isFinite(x + y + x2 + y2)) return
      }
    }
    this.driver.line(x,y,x2,y2,color,sat(opacity),width,glow,color2)
    this.stats.lines++
  }

  dot(x,y,radius,color,opacity=1,glow=0) {
    const pad = radius + glow + 1
    if (!(opacity>0 && radius>0 && Number.isFinite(pad) &&
      x>=-pad && y>=-pad && x<=this.width+pad && y<=this.height+pad)) return
    this.driver.line(x,y,x,y,color,sat(opacity),radius*2,glow,color)
    this.stats.points++
  }

  triangle(x,y,x2,y2,x3,y3,color,opacity=1,color2=color,color3=color) {
    if (!(opacity > 0 && Number.isFinite(x+y+x2+y2+x3+y3))) return
    const left = Math.min(x,x2,x3), right = Math.max(x,x2,x3)
    const top = Math.min(y,y2,y3), bottom = Math.max(y,y2,y3)
    if (right<0 || left>this.width || bottom<0 || top>this.height) return
    if (left < -1e7 || right > 1e7 || top < -1e7 || bottom > 1e7) {
      return largeTriangle(this,x,y,x2,y2,x3,y3,color,opacity,color2,color3)
    }
    this.driver.triangle(x,y,x2,y2,x3,y3,color,sat(opacity),color2,color3)
    this.stats.triangles++
  }

  line(a, b, color, opacity=1, width=1, glow=0, color2=color) {
    const p = this._pair, cam = this.camera
    cam.toClip(a[0],a[1],a[2],a[3],p)
    cam.toClip(b[0],b[1],b[2],b[3],p,4)
    this._segment(p,0,4,color,opacity,width,glow,color2)
  }

  _segment(p,i,j,color,opacity,width,glow,color2) {
    const cam = this.camera, t = this.interval, w = this._weights
    if (!clipSegment(cam,p,i,j,t,w)) return
    const l=t[0], h=t[1], zl=depthAt(cam,p,i,j,w[0],l,w[2]), zh=depthAt(cam,p,i,j,w[1],h,w[3])
    if (!(zl > 0 && zh > 0 && Number.isFinite(zl) && Number.isFinite(zh))) return
    this.stroke(cam.cx+(p[i]*w[0]+p[j]*l)/zl,cam.cy+(p[i+1]*w[0]+p[j+1]*l)/zl,
      cam.cx+(p[i]*w[1]+p[j]*h)/zh,cam.cy+(p[i+1]*w[1]+p[j+1]*h)/zh,
      mixColor(color,color2,l),opacity,width,glow,mixColor(color,color2,h))
  }

  _face(i,j,k,alpha) {
    const {screen:s, colors:c, valid:v} = this
    if (v[i] && v[j] && v[k]) {
      this.triangle(s[i*2],s[i*2+1],s[j*2],s[j*2+1],s[k*2],s[k*2+1],c[i],alpha,c[j],c[k])
      return
    }
    const {polyA:a,polyB:b,camera:cam,clip:p} = this
    faceVertex(a,0,p,i*4,c[i])
    faceVertex(a,7,p,j*4,c[j])
    faceVertex(a,14,p,k*4,c[k])
    let count = 3
    if (cam.orthographic) b.set(a)
    else count = clipPolygon(cam,a,b,3,0)
    if (count < 3) return
    count = clipPolygon(cam,b,a,count,1)
    if (count < 3) return
    const color = faceColor(a,0)
    for (let n=0;n<count*7;n+=7) {
      if (!(a[n+2] > 0)) return
      a[n] = cam.cx + a[n]/a[n+2]
      a[n+1] = cam.cy + a[n+1]/a[n+2]
      if (n>=14) this.triangle(a[0],a[1],a[n-7],a[n-6],a[n],a[n+1],color,alpha,faceColor(a,n-7),faceColor(a,n))
    }
  }

  // Accepts either 4D vertices or a 3D section with stride:3.
  // vertexColor(index, viewW, worldVertices, offset) may provide a color ramp.
  mesh(geometry, options = defaults) {
    const {vertices,edges,faces,triangles} = geometry
    const {matrix,position=origin,scale=1, stride=geometry.dimension == null ? 4 : 3,
      color=0xab95ff, opacity=1, lineWidth=1.35, lineOpacity=1, faceOpacity=.055,
      pointSize=0, glow=0, vertexColor, pointColor, highlight=false} = options
    if (opacity<=0) return this
    if (edges && edges.length % 2 || triangles && triangles.length % 3) throw new RangeError('Incomplete mesh primitive')
    if (!vertices.length) {
      if (edges?.length || triangles?.length || faces?.length) throw new RangeError('Empty vertex buffer')
      return this
    }
    const n = vertices.length / stride
    if (!Number.isInteger(n) || (stride!==3 && stride!==4)) throw new RangeError('Invalid mesh stride')
    if (n > this.valid.length) this._allocate(n)
    const {world,clip,colors,screen,valid,camera:cam} = this
    this.stats.meshes++
    this.stats.vertices += n
    if (stride===4 && scale===1 && matrix) {
      transformPoints4(vertices,matrix,position,world)
    } else {
      for (let i=0,j=0;i<n*4;i+=4,j+=stride) {
        world[i]=vertices[j]*scale; world[i+1]=vertices[j+1]*scale
        world[i+2]=vertices[j+2]*scale; world[i+3]=stride===4 ? vertices[j+3]*scale : 0
      }
      if (matrix) transformPoints4(world.subarray(0,n*4),matrix,position,world)
      else if (position!==origin) {
        for (let i=0;i<n*4;i+=4) for (let j=0;j<4;j++) world[i+j]+=position[j]
      }
    }
    for (let i=0;i<n;i++) {
      const q=i*4
      const w=cam.toClip(world[q],world[q+1],world[q+2],world[q+3],clip,q)
      colors[i]=vertexColor ? vertexColor(i,w,world,q) : color
      if (cam.visible(clip,q)) {
        valid[i]=1
        screen[i*2]=cam.cx+clip[q]/clip[q+2]
        screen[i*2+1]=cam.cy+clip[q+1]/clip[q+2]
      } else {
        valid[i]=0
        screen[i*2]=screen[i*2+1]=NaN
      }
    }
    if (stride === 4 && n >= 96 && !triangles && faces?.length >= 256 && geometry.cells &&
        this.driver._denseMesh?.(geometry, screen, colors, this.stats,
          { opacity, lineWidth, lineOpacity, faceOpacity, pointSize, pointColor, glow, highlight })) {
      return this
    }
    const alpha = faceOpacity*opacity
    if (alpha>0 && triangles) {
      for (let i=0;i<triangles.length;i+=3) {
        const a=triangles[i], b=triangles[i+1], c=triangles[i+2]
        if (!validIndex(a,n) || !validIndex(b,n) || !validIndex(c,n)) throw new RangeError('Triangle index out of range')
        this._face(a,b,c,alpha)
      }
    } else if (alpha>0 && faces) {
      for (const f of faces) {
        if (!f || f.length < 3) throw new RangeError('Faces require at least three indices')
        const first=f[0]
        let prev=f[1]
        if (!validIndex(first,n) || !validIndex(prev,n)) throw new RangeError('Face index out of range')
        for (let j=2;j<f.length;j++) {
          const next=f[j]
          if (!validIndex(next,n)) throw new RangeError('Face index out of range')
          this._face(first,prev,next,alpha)
          prev=next
        }
      }
    }
    if (lineWidth>0 && lineOpacity>0 && edges) {
      const a = lineOpacity*opacity
      for (let k=0;k<edges.length;k+=2) {
        const i=edges[k],j=edges[k+1]
        if (!validIndex(i,n) || !validIndex(j,n)) throw new RangeError('Edge index out of range')
        if (valid[i] && valid[j]) this.stroke(screen[i*2],screen[i*2+1],screen[j*2],screen[j*2+1],colors[i],a,lineWidth,glow,colors[j])
        else this._segment(clip,i*4,j*4,colors[i],a,lineWidth,glow,colors[j])
      }
    }
    if (pointSize>0) {
      for (let i=0;i<n;i++) if (valid[i]) {
        const x=screen[i*2],y=screen[i*2+1]
        this.dot(x,y,pointSize/2,pointColor ?? colors[i],opacity,glow*1.6)
        if (highlight) this.dot(x,y,pointSize*.28,0xffffff,opacity)
      }
    }
    return this
  }

  dispose() { this.driver.dispose() }
}
