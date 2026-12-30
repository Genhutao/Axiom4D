// Screen-space primitives shared by WebGL 1 and 2. A single interleaved upload
// batches translucent triangles, anti-aliased capsules, glow and round points.
// All inputs use 0xRRGGBB and unpremultiplied opacity.
function colorWord(color, opacity) {
  const alpha = Math.min(255, Math.max(0, opacity * 255 + 0.5)) | 0
  return (color >> 16 & 255) | (color & 0xff00) | ((color & 255) << 16) | (alpha << 24)
}

function shader(gl, type, source) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, source)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw Error(message || 'Shader compilation failed')
  }
  return sh
}

function createProgram(gl, modern) {
  const v = shader(gl, gl.VERTEX_SHADER, (modern ? '#version 300 es\n#define attribute in\n#define varying out\n' : '') + `
    attribute vec2 aPosition;
    attribute vec4 aColor;
    attribute vec2 aDelta;
    attribute vec3 aStroke;
    uniform vec2 uScale;
    varying lowp vec4 vColor;
    varying mediump vec2 vDelta;
    varying mediump vec3 vStroke;
    void main() {
      gl_Position = vec4(aPosition * uScale + vec2(-1.0, 1.0), 0.0, 1.0);
      vColor = aColor;
      vDelta = aDelta;
      vStroke = aStroke;
    }`)
  const f = shader(gl, gl.FRAGMENT_SHADER, (modern ? '#version 300 es\n#define varying in\nout lowp vec4 fragment;\n' : '#define fragment gl_FragColor\n') + `
    precision mediump float;
    varying lowp vec4 vColor;
    varying mediump vec2 vDelta;
    varying mediump vec3 vStroke;
    uniform float uAA;
    void main() {
      float alpha = vColor.a;
      if (vStroke.y >= 0.0) {
        float d = length(vec2(vDelta.x - clamp(vDelta.x, 0.0, vStroke.x), vDelta.y));
        float edge = d - vStroke.y;
        float coverage = 1.0 - smoothstep(-uAA, uAA, edge);
        if (vStroke.z > 0.0) {
          float falloff = max(0.0, edge) / vStroke.z;
          coverage += (1.0-coverage) * 0.46 * exp2(-5.5*falloff);
        }
        alpha *= coverage;
      }
      fragment = vec4(vColor.rgb*alpha, alpha);
    }`)
  const program = gl.createProgram()
  gl.attachShader(program, v)
  gl.attachShader(program, f)
  gl.linkProgram(program)
  gl.deleteShader(v)
  gl.deleteShader(f)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw Error(info || 'Shader link failed')
  }
  return program
}

export class GLBackend {
  constructor(canvas, gl, modern) {
    this.name = modern ? 'WebGL 2' : 'WebGL 1'
    this.canvas = canvas
    this.gl = gl
    this.modern = modern
    this.lost = false
    this.count = 0
    this.floats = new Float32Array(8 * 6144)
    this.words = new Uint32Array(this.floats.buffer)
    this.restore = () => { this.init(); this.lost = false }
    this.lose = event => { event.preventDefault(); this.lost = true }
    this.init()
    canvas.addEventListener('webglcontextlost', this.lose)
    canvas.addEventListener('webglcontextrestored', this.restore)
  }

  init() {
    const gl = this.gl
    const program = this.program = createProgram(gl, this.modern)
    this.buffer = gl.createBuffer()
    this.bytes = 0
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    this.scale = gl.getUniformLocation(program, 'uScale')
    this.aa = gl.getUniformLocation(program, 'uAA')
    // A new renderer may be reusing a context owned by an earlier pipeline.
    // Disabled attributes may still reference buffers deleted during disposal.
    const limit=gl.getParameter(gl.MAX_VERTEX_ATTRIBS)
    for(let i=0;i<limit;i++)gl.disableVertexAttribArray(i)
    gl.disable(gl.DEPTH_TEST)
    for (const [name, size, offset] of [['aPosition',2,0], ['aColor',4,8], ['aDelta',2,12], ['aStroke',3,20]]) {
      const loc = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(loc)
      const color = name === 'aColor'
      gl.vertexAttribPointer(loc, size, color ? gl.UNSIGNED_BYTE : gl.FLOAT, color, 32, offset)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
  }

  begin(width, height, ratio) {
    this.count = this.calls = 0
    if (this.lost) return
    const gl = this.gl
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.uniform2f(this.scale, 2/width, -2/height)
    gl.uniform1f(this.aa, 0.68 / ratio)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  reserve(n) {
    if (this.count + n <= this.floats.length) return
    // Keep peak memory bounded even for very large frames.
    if (this.floats.length >= 8 * 98304) { this.flush(); return }
    const larger = new Float32Array(this.floats.length * 2)
    larger.set(this.floats)
    this.floats = larger
    this.words = new Uint32Array(larger.buffer)
  }

  vertex(x, y, rgba, u, v, length, r, glow) {
    const i = this.count
    const a = this.floats
    a[i] = x; a[i+1] = y; this.words[i+2] = rgba
    a[i+3] = u; a[i+4] = v
    a[i+5] = length; a[i+6] = r; a[i+7] = glow
    this.count += 8
  }

  triangle(x, y, x2, y2, x3, y3, color, opacity, color2 = color, color3 = color) {
    this.reserve(24)
    this.vertex(x, y, colorWord(color, opacity), 0, 0, 0, -1, 0)
    this.vertex(x2, y2, colorWord(color2, opacity), 0, 0, 0, -1, 0)
    this.vertex(x3, y3, colorWord(color3, opacity), 0, 0, 0, -1, 0)
  }

  line(x, y, x2, y2, color, opacity, width, glow, color2 = color) {
    this.reserve(48)
    const a = colorWord(color, opacity), b = colorWord(color2, opacity)
    const dx = x2 - x, dy = y2 - y
    const len = Math.sqrt(dx*dx + dy*dy)
    const tx = len > 1e-6 ? dx/len : 1, ty = len > 1e-6 ? dy/len : 0
    const r = width / 2, h = r + 1 + glow
    const u = tx*h, v = ty*h
    const ax = x - u + v, ay = y - v - u
    const bx = x2 + u + v, by = y2 + v - u
    const cx = x - u - v, cy = y - v + u
    const dx2 = x2 + u - v, dy2 = y2 + v + u
    this.vertex(ax, ay, a, -h, -h, len, r, glow)
    this.vertex(bx, by, b, len+h, -h, len, r, glow)
    this.vertex(cx, cy, a, -h, h, len, r, glow)
    this.vertex(cx, cy, a, -h, h, len, r, glow)
    this.vertex(bx, by, b, len+h, -h, len, r, glow)
    this.vertex(dx2, dy2, b, len+h, h, len, r, glow)
  }

  flush() {
    if (!this.count || this.lost) { this.count = 0; return }
    const gl = this.gl
    if (this.bytes < this.floats.byteLength) {
      this.bytes = this.floats.byteLength
      gl.bufferData(gl.ARRAY_BUFFER, this.bytes, gl.DYNAMIC_DRAW)
    }
    if (this.modern) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.floats, 0, this.count)
    else gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.floats.subarray(0, this.count))
    gl.drawArrays(gl.TRIANGLES, 0, this.count / 8)
    this.calls++
    this.count = 0
  }

  dispose() {
    const { canvas, gl } = this
    canvas.removeEventListener('webglcontextlost', this.lose)
    canvas.removeEventListener('webglcontextrestored', this.restore)
    gl.deleteBuffer(this.buffer)
    gl.deleteProgram(this.program)
  }
}

const css = color => '#' + (color & 0xffffff).toString(16).padStart(6, '0')

// Reuse index lists, not canvas paths. The projected vertices move every
// frame. A 4-bit key per channel groups similar colors while the displayed
// color is their true average (including exact monochrome materials).
class CanvasGroups {
  constructor() {
    this.lookup = new Uint16Array(4096)
    this.groups = []
    this.count = 0
  }

  add(index, r, g, b) {
    const key = ((r & 240) << 4) | (g & 240) | (b >> 4)
    let id = this.lookup[key]
    if (!id) {
      id = this.lookup[key] = ++this.count
      const entry = this.groups[id] ?? (this.groups[id] = { ids: [] })
      entry.key = key
      entry.n = entry.r = entry.g = entry.b = 0
    }
    const entry = this.groups[id]
    entry.ids[entry.n++] = index
    entry.r += r; entry.g += g; entry.b += b
  }

  draw(fn) {
    for (let i = 1; i <= this.count; i++) {
      const { key, ids, n, r, g, b } = this.groups[i]
      this.lookup[key] = 0
      const color = (Math.round(r/n) << 16) | (Math.round(g/n) << 8) | Math.round(b/n)
      fn(ids, n, css(color))
    }
    this.count = 0
  }
}

export class CanvasBackend {
  constructor(canvas) {
    this.name = 'Canvas 2D'
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', {alpha:true})
    if (!this.ctx) throw new Error('Canvas 2D is unavailable')
  }
  begin(w, h, ratio) {
    this.calls = 0
    this.width = w
    this.height = h
    const c = this.ctx
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.clearRect(0, 0, w + 1, h + 1)
    c.lineCap = 'round'
  }
  gradient(x,y,x2,y2,a,b) {
    if (a === b || (x === x2 && y === y2)) return css(a)
    const g = this.ctx.createLinearGradient(x, y, x2, y2)
    g.addColorStop(0, css(a))
    g.addColorStop(1, css(b))
    return g
  }
  // Fast path for dense convex polytopes fully inside both near planes and
  // the viewport. Preserve every face/edge/vertex. Approximate gradients by
  // local colors and fold tiny glows into antialiasing on software canvases.
  _denseMesh(mesh, screen, colors, stats, style) {
    const { faces, edges } = mesh
    const n = mesh.vertices.length / 4
    const { opacity, lineWidth, lineOpacity, faceOpacity, pointSize, pointColor, glow, highlight } = style
    const c = this.ctx
    if (glow < 0 || !Number.isFinite(opacity + lineWidth + lineOpacity + faceOpacity + pointSize + glow) ||
        (pointSize > 0 && typeof c.arc !== 'function')) return false
    for (let i = 0; i < n * 2; i += 2) {
      const x = screen[i], y = screen[i+1]
      // NaNs from clipped vertices also fail this test. The conventional
      // path handles near-plane clipping and viewport culling per primitive.
      if (!(x >= 0 && x <= this.width && y >= 0 && y <= this.height)) return false
    }
    const groups = this._groups ?? (this._groups = new CanvasGroups())
    if (faceOpacity > 0) {
      for (let i = 0; i < faces.length; i++) {
        const f = faces[i]
        if(f.length<3)throw RangeError('Expected at least three vertices in a face')
        let r = 0, g = 0, b = 0
        for (let j = 0; j < f.length; j++) {
          if(!Number.isInteger(f[j])||f[j]<0||f[j]>=n)throw RangeError('Face index out of range')
          const color = colors[f[j]]
          r += color >> 16 & 255; g += color >> 8 & 255; b += color & 255
        }
        groups.add(i, r/f.length, g/f.length, b/f.length)
        stats.triangles += f.length - 2
      }
      c.globalAlpha = Math.min(1, faceOpacity * opacity)
      groups.draw((ids, count, color) => {
        c.fillStyle = color
        // Limit path complexity and retain translucent depth at overlaps.
        for (let start = 0; start < count; start += 24) {
          const end = Math.min(start + 24, count)
          c.beginPath()
          for (let k = start; k < end; k++) {
            const f = faces[ids[k]]
            const a = f[0]*2, b = f[1]*2, d = f[2]*2
            const x = screen[a], y = screen[a+1]
            // Same winding prevents opposite projected faces from cancelling.
            const forward = (screen[b]-x)*(screen[d+1]-y) >= (screen[b+1]-y)*(screen[d]-x)
            c.moveTo(x, y)
            for (let j = 1; j < f.length; j++) {
              const p = f[forward ? j : f.length-j]*2
              c.lineTo(screen[p], screen[p+1])
            }
            c.closePath()
          }
          c.fill()
          this.calls++
        }
      })
    }
    if (lineWidth > 0 && lineOpacity > 0 && edges) {
      for (let i = 0; i < edges.length; i += 2) {
        if(!Number.isInteger(edges[i])||!Number.isInteger(edges[i+1])||edges[i]<0||
           edges[i]>=n||edges[i+1]<0||edges[i+1]>=n)throw RangeError('Edge index out of range')
        const a = colors[edges[i]], b = colors[edges[i+1]]
        groups.add(i, ((a>>16&255)+(b>>16&255))/2, ((a>>8&255)+(b>>8&255))/2, ((a&255)+(b&255))/2)
      }
      const alpha = Math.min(1, lineOpacity * opacity)
      const feather = Math.min(2, Math.max(0, glow))
      if (pointSize >= lineWidth) c.lineCap = 'butt'
      groups.draw((ids, count, color) => {
        c.strokeStyle = color
        c.beginPath()
        for (let i = 0; i < count; i++) {
          const a = edges[ids[i]]*2, b = edges[ids[i]+1]*2
          c.moveTo(screen[a], screen[a+1]); c.lineTo(screen[b], screen[b+1])
        }
        if (glow > 2) {
          c.lineWidth = lineWidth + glow * 0.62
          c.globalAlpha = alpha * 0.19
          c.stroke()
          this.calls++
        }
        c.lineWidth = lineWidth + 0.12 * feather
        c.globalAlpha = Math.min(1, alpha * (1 + 0.09 * feather))
        c.stroke()
        this.calls++
      })
      c.lineCap = 'round'
      stats.lines += edges.length / 2
    }
    if (pointSize > 0) {
      c.globalAlpha = Math.min(opacity, 1)
      const dots = (ids, count, color, radius) => {
        c.fillStyle = color
        c.beginPath()
        for (let j = 0; j < count; j++) {
          const k = (ids ? ids[j] : j)*2
          const x = screen[k], y = screen[k+1]
          c.moveTo(x + radius, y)
          c.arc(x, y, radius, 0, 2 * Math.PI)
        }
        c.fill()
        this.calls++
        stats.points += count
      }
      for (let i = 0; i < n; i++) {
        const a = pointColor ?? colors[i]
        groups.add(i, a>>16&255, a>>8&255, a&255)
      }
      groups.draw((ids, count, color) => dots(ids, count, color, pointSize / 2 + Math.min(0.4, glow * 0.16)))
      if (highlight) dots(null, n, '#ffffff', pointSize * 0.28)
    }
    return true
  }
  triangle(x, y, x2, y2, x3, y3, color, opacity, color2 = color, color3 = color) {
    const c = this.ctx
    c.globalAlpha = opacity
    c.fillStyle = this.gradient(x, y, x3, y3, color, color3 === color ? color2 : color3)
    c.beginPath()
    c.moveTo(x, y); c.lineTo(x2, y2); c.lineTo(x3, y3)
    c.closePath(); c.fill()
    this.calls++
  }
  line(x, y, x2, y2, color, opacity, width, glow, color2 = color) {
    const c = this.ctx
    c.strokeStyle = this.gradient(x, y, x2, y2, color, color2)
    c.beginPath()
    c.moveTo(x,y); c.lineTo(x2,y2)
    if (glow > 0) {
      c.globalAlpha = opacity * .08
      c.lineWidth = width + glow
      c.stroke()
      c.globalAlpha = opacity * .15
      c.lineWidth = width + glow*.4
      c.stroke()
      this.calls += 2
    }
    c.globalAlpha = opacity
    c.lineWidth = width
    c.stroke()
    this.calls++
  }
  flush() { this.ctx.globalAlpha = 1 }
  dispose() { this._groups = null }
}

export function createBackend(canvas, mode = 'auto', options = {}) {
  if (!['auto','webgl2','webgl','canvas'].includes(mode)) throw new RangeError('Unknown graphics backend ' + mode)
  const attributes = { alpha: true, premultipliedAlpha: true, antialias: false,
    depth: true, stencil: false, preserveDrawingBuffer: false, ...options }
  for (const name of ['webgl2','webgl']) {
    if (mode !== name && mode !== 'auto') continue
    let gl
    try { gl = canvas.getContext(name, attributes) } catch { continue }
    if (gl) return new GLBackend(canvas, gl, name === 'webgl2')
  }
  return new CanvasBackend(canvas)
}
