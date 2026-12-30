// Four spatial coordinates, column-major matrices, column vectors.
// Translation is kept separate. The fourth component is never a homogeneous 1.
export const PLANES4 = Object.freeze(['XY', 'XZ', 'XW', 'YZ', 'YW', 'ZW'])
const firstAxis = [0, 0, 0, 1, 1, 2]
const secondAxis = [1, 2, 3, 2, 3, 3]

export function vec4(x = 0, y = 0, z = 0, w = 0) {
  const out = new Float64Array(4)
  out[0] = x
  out[1] = y
  out[2] = z
  out[3] = w
  return out
}

export function add4(a, b, out = vec4()) {
  for (let i = 0; i < 4; i++) out[i] = a[i] + b[i]
  return out
}

export function sub4(a, b, out = vec4()) {
  for (let i = 0; i < 4; i++) out[i] = a[i] - b[i]
  return out
}

export function scale4(v, factor, out = vec4()) {
  for (let i = 0; i < 4; i++) out[i] = v[i] * factor
  return out
}

export function dot4(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
}

export function length4(v) {
  return Math.hypot(v[0], v[1], v[2], v[3])
}

export function normalize4(v, out = vec4()) {
  const n = length4(v) || 1
  for (let i = 0; i < 4; i++) out[i] = v[i] / n
  return out
}

// Generalized cross product, oriented so cross4(X, Y, Z) = W.
export function cross4(a, b, c, out = vec4()) {
  const xy = a[0] * b[1] - a[1] * b[0]
  const xz = a[0] * b[2] - a[2] * b[0]
  const xw = a[0] * b[3] - a[3] * b[0]
  const yz = a[1] * b[2] - a[2] * b[1]
  const yw = a[1] * b[3] - a[3] * b[1]
  const zw = a[2] * b[3] - a[3] * b[2]
  const x = c[0], y = c[1], z = c[2], w = c[3]
  out[0] = -yz * w + yw * z - zw * y
  out[1] = xz * w - xw * z + zw * x
  out[2] = -xy * w + xw * y - yw * x
  out[3] = xy * z - xz * y + yz * x
  return out
}

export function mat4(out = new Float64Array(16)) {
  out.fill(0, 0, 16)
  out[0] = out[5] = out[10] = out[15] = 1
  return out
}

export function transpose4(m, out = mat4()) {
  for (let i = 0; i < 4; i++) {
    out[i * 5] = m[i * 5]
    for (let j = i + 1; j < 4; j++) {
      const a = i * 4 + j, b = j * 4 + i, value = m[a]
      out[a] = m[b]
      out[b] = value
    }
  }
  return out
}

// Read the entire left factor first to allow multiply4(a, b, a) in hot loops.
export function multiply4(a, b, out = mat4()) {
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3]
  const a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7]
  const a8 = a[8], a9 = a[9], a10 = a[10], a11 = a[11]
  const a12 = a[12], a13 = a[13], a14 = a[14], a15 = a[15]
  for (let i = 0; i < 16; i += 4) {
    const x = b[i], y = b[i + 1], z = b[i + 2], w = b[i + 3]
    out[i]     = a0 * x + a4 * y + a8 * z + a12 * w
    out[i + 1] = a1 * x + a5 * y + a9 * z + a13 * w
    out[i + 2] = a2 * x + a6 * y + a10 * z + a14 * w
    out[i + 3] = a3 * x + a7 * y + a11 * z + a15 * w
  }
  return out
}

function rotateRows(m, i, j, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  for (let k = 0; k < 16; k += 4) {
    const x = m[k + i], y = m[k + j]
    m[k + i] = c * x - s * y
    m[k + j] = s * x + c * y
  }
  return m
}

// Left-multiply by a single rotation. Positive angles send axis i towards j.
export function rotatePlane4(matrix, i, j, angle, out = mat4()) {
  if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || i > 3 ||
      j < 0 || j > 3 || i === j || !Number.isFinite(angle)) {
    throw new RangeError('Expected two distinct axes in [0, 3] and a finite angle')
  }
  if (out !== matrix) {
    for (let k = 0; k < 16; k++) out[k] = matrix[k]
  }
  return rotateRows(out, i, j, angle)
}

export function rotation4(angles = [], out = mat4()) {
  mat4(out)
  for (let k = 0; k < 6; k++) {
    const angle = angles[k] ?? 0
    if (!Number.isFinite(angle)) throw new RangeError('Angles must be finite')
    if (angle !== 0) rotateRows(out, firstAxis[k], secondAxis[k], angle)
  }
  return out
}

export function transform4(m, p, out = vec4()) {
  const x = p[0], y = p[1], z = p[2], w = p[3]
  out[0] = m[0] * x + m[4] * y + m[8] * z + m[12] * w
  out[1] = m[1] * x + m[5] * y + m[9] * z + m[13] * w
  out[2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w
  out[3] = m[3] * x + m[7] * y + m[11] * z + m[15] * w
  return out
}

export function transformPoints4(vertices, m, translation = null, out = new Float64Array(vertices.length)) {
  if (vertices.length % 4 || out.length < vertices.length || m.length !== 16 ||
      (translation != null && translation.length < 4)) {
    throw new RangeError('Invalid vertex, matrix, translation or output buffer size')
  }
  const tx = translation ? translation[0] : 0, ty = translation ? translation[1] : 0
  const tz = translation ? translation[2] : 0, tw = translation ? translation[3] : 0
  const a0 = m[0], a1 = m[1], a2 = m[2], a3 = m[3]
  const a4 = m[4], a5 = m[5], a6 = m[6], a7 = m[7]
  const a8 = m[8], a9 = m[9], a10 = m[10], a11 = m[11]
  const a12 = m[12], a13 = m[13], a14 = m[14], a15 = m[15]
  for (let i = 0; i < vertices.length; i += 4) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2], w = vertices[i + 3]
    out[i]     = a0 * x + a4 * y + a8 * z + a12 * w + tx
    out[i + 1] = a1 * x + a5 * y + a9 * z + a13 * w + ty
    out[i + 2] = a2 * x + a6 * y + a10 * z + a14 * w + tz
    out[i + 3] = a3 * x + a7 * y + a11 * z + a15 * w + tw
  }
  return out
}

// Regard xyzw as a quaternion with scalar w. Left multiplication by the
// conjugate of a unit normal sends it to W and gives a continuous tangent
// frame over the entire 3-sphere, even when an animated normal crosses W=0.
export function planeFrame4(normal, out = mat4()) {
  const n = length4(normal)
  if (!(n > 0 && Number.isFinite(n))) throw new RangeError('Invalid plane normal')
  const x = normal[0] / n, y = normal[1] / n, z = normal[2] / n, w = normal[3] / n
  out[0] = w
  out[1] = -z
  out[2] = y
  out[3] = x
  out[4] = z
  out[5] = w
  out[6] = -x
  out[7] = y
  out[8] = -y
  out[9] = x
  out[10] = w
  out[11] = z
  out[12] = -x
  out[13] = -y
  out[14] = -z
  out[15] = w
  return out
}

// Project from (0,0,0,distance) to W=0. Clipped points leave out untouched.
export function project4(point, distance = 4, out = new Float64Array(3), near = 1e-4) {
  if (!(distance > 0 && near > 0 && Number.isFinite(distance) && Number.isFinite(near))) {
    throw new RangeError('Projection distance and near must be positive and finite')
  }
  const depth = distance - point[3]
  if (depth < near) return null
  const scale = distance / depth
  out[0] = point[0] * scale
  out[1] = point[1] * scale
  out[2] = point[2] * scale
  return out
}

// Clip a segment in 4D before the perspective divide. The endpoint on the
// invisible side is replaced by the exact intersection with the near plane.
export function projectSegment4(a, b, distance = 4, out = new Float64Array(6), near = 1e-4) {
  if (!(distance > 0 && near > 0 && Number.isFinite(distance) && Number.isFinite(near))) {
    throw new RangeError('Projection distance and near must be positive and finite')
  }
  const da = distance - a[3], db = distance - b[3]
  if (da < near && db < near) return null
  const ta = da < near ? (near - da) / (db - da) : 0
  const tb = db < near ? (near - db) / (da - db) : 0
  const sa = distance / Math.max(near, da), sb = distance / Math.max(near, db)
  for (let k = 0; k < 3; k++) {
    const x = a[k], y = b[k]
    out[k] = ((1 - ta) * x + ta * y) * sa
    out[k + 3] = ((1 - tb) * y + tb * x) * sb
  }
  return out
}
