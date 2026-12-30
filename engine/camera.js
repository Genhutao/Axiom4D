/**
 * Two pinholes, one homogeneous transform. Work in camera coordinates until
 * both near planes have been clipped. No division by (distance4 - w) at w=d.
 * The view looks down -Z after 4D projection. Y is up, screen pixels are CSS px.
 */
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const NEAR_EPS = 32 * Number.EPSILON

function fits(value, out) {
  return Number.isFinite(value) && (out.BYTES_PER_ELEMENT !== 4 || Number.isFinite(Math.fround(value)))
}

export class Camera4 {
  constructor(options = {}) {
    this.position = new Float64Array(4)
    this.view = null
    this.yaw = 0
    this.pitch = 0
    this.distance4 = 5
    this.distance3 = 8
    this.near4 = 0.08
    this.near3 = 0.08
    this.orthographic = false
    this.zoom = 1
    this.offsetX = this.offsetY = 0
    Object.assign(this, options)
    this._temp = new Float64Array(4)
    this.update(800, 600)
  }

  update(width = this.width, height = this.height) {
    const { distance3, distance4, near4, near3, zoom, position, view } = this
    if (!(width > 0 && height > 0 && distance3 > near3 && distance4 > near4 &&
        near4 > 0 && near3 > 0 && zoom > 0 && Number.isFinite(width + height + distance3 + distance4 + zoom))) {
      throw new RangeError('Invalid camera frustum')
    }
    if (!Number.isFinite(this.yaw) || !Number.isFinite(this.pitch) ||
        !Number.isFinite(this.offsetX) || !Number.isFinite(this.offsetY) ||
        position?.length !== 4 || (view != null && view.length !== 16)) {
      throw new RangeError('Invalid camera pose or offset')
    }
    for (let i = 0; i < 4; i++) if (!Number.isFinite(position[i])) throw new RangeError('Invalid camera position')
    if (view) for (let i = 0; i < 16; i++) if (!Number.isFinite(view[i])) throw new RangeError('Invalid camera view')
    this.width = width
    this.height = height
    this.cx = width * 0.5 + this.offsetX
    this.cy = height * 0.5 + this.offsetY
    this.scale = Math.min(width, height) * this.zoom * 0.25
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw)
    const h = Math.cos(this.pitch), v = Math.sin(this.pitch)
    this.xx = c
    this.xz = s
    this.yx = s * v
    this.yy = h
    this.yz = -c * v
    this.zx = -s * h
    this.zy = v
    this.zz = h * c
    this.k = this.orthographic ? 1 : distance4
    this.focal = this.scale * this.k * distance3
    if (!(this.focal > 0 && Number.isFinite(this.focal) && Number.isFinite(this.cx) && Number.isFinite(this.cy))) {
      throw new RangeError('Camera projection exceeds numeric range')
    }
    return this
  }

  // Result [x numerator, y numerator, final divisor, 4D divisor].
  toClip(x, y, z, w, out, offset = 0) {
    const p = this.position
    x -= p[0]; y -= p[1]; z -= p[2]; w -= p[3]
    const m = this.view
    if (m) {
      const a = x, b = y, c = z
      x = m[0]*a + m[4]*b + m[8]*c + m[12]*w
      y = m[1]*a + m[5]*b + m[9]*c + m[13]*w
      z = m[2]*a + m[6]*b + m[10]*c + m[14]*w
      w = m[3]*a + m[7]*b + m[11]*c + m[15]*w
    }
    const u = this.orthographic ? 1 : this.distance4 - w
    out[offset] = (this.xx*x + this.xz*z) * this.focal
    out[offset+1] = -(this.yx*x + this.yy*y + this.yz*z) * this.focal
    out[offset+2] = this.distance3 * u - (this.zx*x + this.zy*y + this.zz*z) * this.k
    out[offset+3] = u
    return w
  }

  // All point, segment and polygon tests share the same near-plane convention.
  // Snap signed distances within roundoff at the scale of the subtraction.
  // Keep positive eye depths mandatory, even for an extremely small near.
  _gap4(u) {
    const gap = u - this.near4
    return u > 0 && Math.abs(gap) <= NEAR_EPS * this.distance4 ? 0 : gap
  }

  _gap3(d, u) {
    const gap = d - this.near3 * u
    // At the intersection of both near planes, u can be tiny because it
    // was obtained by subtracting W from distance4. Account for that earlier
    // subtraction as well as the current one when bounding roundoff.
    const scale = Math.max(u, this.k)
    return d > 0 && u > 0 && Math.abs(gap) <= NEAR_EPS * this.distance3 * scale ? 0 : gap
  }

  visible(a, i = 0) {
    const d = a[i+2], u = a[i+3]
    return d > 0 && u > 0 && Number.isFinite(d) && Number.isFinite(u) &&
      (this.orthographic || u >= this.near4 || this._gap4(u) >= 0) &&
      (d >= this.near3 * u || this._gap3(d, u) >= 0) &&
      Number.isFinite(a[i]) && Number.isFinite(a[i+1])
  }

  project(point, out = new Float64Array(3)) {
    const a = this._temp
    this.toClip(point[0], point[1], point[2], point[3], a)
    if (!this.visible(a)) return null
    const x = this.cx + a[0] / a[2], y = this.cy + a[1] / a[2], ratio = this.focal / a[2]
    if (!fits(x, out) || !fits(y, out) || !fits(ratio, out)) return null
    out[0] = x
    out[1] = y
    out[2] = ratio
    return out
  }

  // Return a point on a chosen pair of depth planes in view coordinates.
  // view, when set, must be orthonormal to unproject by its transpose.
  unproject(x, y, depth = 0, w = 0, out = new Float64Array(4)) {
    const u = this.orthographic ? 1 : this.distance4 - w
    const d = this.distance3 * u - depth * this.k
    if (!(u > 0 && d > 0 && Number.isFinite(u) && Number.isFinite(d)) ||
        (!this.orthographic && this._gap4(u) < 0) || this._gap3(d, u) < 0) return null
    x = (x - this.cx) * d / this.focal
    y = (this.cy - y) * d / this.focal
    const a = this.xx*x + this.yx*y + this.zx*depth
    const b = this.yy*y + this.zy*depth
    const c = this.xz*x + this.yz*y + this.zz*depth
    const p = this.position, m = this.view
    const px = p[0] + (m ? m[0]*a + m[1]*b + m[2]*c + m[3]*w : a)
    const py = p[1] + (m ? m[4]*a + m[5]*b + m[6]*c + m[7]*w : b)
    const pz = p[2] + (m ? m[8]*a + m[9]*b + m[10]*c + m[11]*w : c)
    const pw = p[3] + (m ? m[12]*a + m[13]*b + m[14]*c + m[15]*w : w)
    if (!fits(px, out) || !fits(py, out) || !fits(pz, out) || !fits(pw, out)) return null
    out[0] = px; out[1] = py; out[2] = pz; out[3] = pw
    return out
  }

  orbit(dx, dy) {
    this.yaw += dx
    this.pitch = clamp(this.pitch + dy, -1.56, 1.56)
    return this.update()
  }
}

// Clip segment to both positive half spaces. The interval also interpolates
// attributes (e.g. colors) consistently when one endpoint is behind the eye.
export function clipSegment(camera, data, i, j, interval, extra = null) {
  let start = 0, end = 1, startWeight = 1, endWeight = 0, startPlane = -1, endPlane = -1
  for (let p = camera.orthographic ? 1 : 0; p < 2; p++) {
    let a = p ? camera._gap3(data[i+2], data[i+3]) : camera._gap4(data[i+3])
    let b = p ? camera._gap3(data[j+2], data[j+3]) : camera._gap4(data[j+3])
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 && b < 0) return false
    if (a >= 0 && b >= 0) continue
    if (!Number.isFinite(a - b)) { a *= .5; b *= .5 }
    // Compute the smaller weight directly. Derive the larger one from it
    // so rounding cannot reverse the order of almost coincident crossings.
    // Keep both: the larger weight alone may round all the way to one.
    let t, s
    if (Math.abs(a) <= Math.abs(b)) { t = a / (a - b); s = 1 - t }
    else { s = b / (b - a); t = 1 - s }
    if (a < 0 && (t > start || t === start && s < startWeight)) {
      start = t; startWeight = s; startPlane = p
    }
    if (b < 0 && (t < end || t === end && s > endWeight)) {
      end = t; endWeight = s; endPlane = p
    }
  }
  interval[0] = start
  interval[1] = end
  if (extra) {
    extra[0] = startWeight; extra[1] = endWeight
    extra[2] = startPlane; extra[3] = endPlane
  }
  return start < end || start === end && startWeight >= endWeight
}
