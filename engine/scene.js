import { Camera4 } from './camera.js'
import { box4, cell24, cell120, cell600, crossPolytope4, simplex4, tesseract } from './geometry.js'
import { mat4, rotation4 } from './math.js'
import { World4 } from './physics.js'
import { Scene } from './runtime.js'

// A closed JSON schema. Loading a scene never resolves script paths, URLs,
// arbitrary constructors, or unbounded user-supplied geometry.
const geometryTypes = new Map([
  ['tesseract', [tesseract, 1]], ['simplex4', [simplex4, 1]],
  ['crossPolytope4', [crossPolytope4, 1]], ['box4', [box4, 2]],
  ['cell24', [cell24, 4]], ['cell120', [cell120, 48]], ['cell600', [cell600, 48]],
])
const maxCost = 4096
const maxBodies = 256
const maxText = 8 * 1024 * 1024
const zero4 = [0, 0, 0, 0], ones = [1, 1, 1, 1]
const zero6 = [0, 0, 0, 0, 0, 0]
const rootKeys = new Set(['version', 'tick', 'time', 'gravity', 'camera', 'objects'])
const cameraKeys = new Set(['position', 'view', 'yaw', 'pitch', 'distance4', 'distance3',
  'near4', 'near3', 'orthographic', 'zoom', 'offsetX', 'offsetY'])
const objectKeys = new Set(['id', 'mesh', 'halfExtents', 'visible', 'position', 'rotation',
  'previousPosition', 'previousRotation', 'spin', 'scale', 'body', 'color', 'opacity',
  'faceOpacity', 'lineWidth', 'lineOpacity', 'pointSize', 'glow'])
const bodyKeys = new Set(['shape', 'radius', 'halfExtents', 'velocity', 'force', 'mass', 'kinematic',
  'restitution', 'friction', 'damping', 'gravityScale', 'sensor', 'group', 'mask', 'enabled', 'ccd'])

function checkedObject(value, allowed, path) {
  if (!value || typeof value !== 'object' ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new TypeError(path + ' must be a plain object')
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (!allowed.has(key)) throw new TypeError('Unknown field ' + path + '.' + key)
    if (!('value' in Object.getOwnPropertyDescriptor(value, key))) {
      throw new TypeError(path + ' cannot contain accessors')
    }
  }
  return value
}

function number(value, fallback, path, lo = -1e12, hi = 1e12) {
  if (value === undefined) value = fallback
  if (!Number.isFinite(value) || value < lo || value > hi) throw new RangeError('Invalid ' + path)
  return value
}

function integer(value, fallback, path, min, max) {
  const n = number(value, fallback, path, min, max)
  if (!Number.isSafeInteger(n)) throw new RangeError('Invalid integer ' + path)
  return n
}

function boolean(value, fallback, path) {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') throw new TypeError('Invalid ' + path)
  return value
}

function vector(value, fallback, path, lo, hi) {
  if (value === undefined) value = fallback
  if (!(Array.isArray(value) || ArrayBuffer.isView(value)) || value.length !== fallback.length) {
    throw new TypeError(path + ' requires ' + fallback.length + ' numbers')
  }
  const result = new Array(fallback.length)
  for (let i = 0; i < result.length; i++) result[i] = number(value[i], NaN, path, lo, hi)
  return result
}

function readCamera(data = {}) {
  const c = checkedObject(data, cameraKeys, 'camera')
  const result = {
    position: vector(c.position, zero4, 'camera.position'),
    view: c.view == null ? null : vector(c.view, mat4(), 'camera.view', -1.001, 1.001),
    yaw: number(c.yaw, 0, 'camera.yaw'),
    pitch: number(c.pitch, 0, 'camera.pitch'),
    distance4: number(c.distance4, 5, 'camera.distance4', 1e-5, 1e7),
    distance3: number(c.distance3, 8, 'camera.distance3', 1e-5, 1e7),
    near4: number(c.near4, 0.08, 'camera.near4', 1e-6, 1e7),
    near3: number(c.near3, 0.08, 'camera.near3', 1e-6, 1e7),
    orthographic: boolean(c.orthographic, false, 'camera.orthographic'),
    zoom: number(c.zoom, 1, 'camera.zoom', 1e-5, 1e4),
    offsetX: number(c.offsetX, 0, 'camera.offsetX', -1e6, 1e6),
    offsetY: number(c.offsetY, 0, 'camera.offsetY', -1e6, 1e6),
  }
  if (result.distance4 <= result.near4 || result.distance3 <= result.near3) {
    throw new RangeError('Invalid camera near plane')
  }
  // Camera4.unproject uses the transpose as the inverse.
  const m = result.view
  if (m) {
    for (let i = 0; i < 4; i++) {
      for (let j = i; j < 4; j++) {
        let dot = 0
        for (let k = 0; k < 4; k++) dot += m[4 * i + k] * m[4 * j + k]
        if (Math.abs(dot - Number(i === j)) > 1e-5) throw new RangeError('Invalid camera.view basis')
      }
    }
  }
  return result
}

function readBody(data, item) {
  if (data == null) return null
  const b = checkedObject(data, bodyKeys, 'body')
  const box = item.mesh === 'tesseract' || item.mesh === 'box4'
  const shape = b.shape === undefined ? (box ? 'box' : 'sphere') : b.shape
  const ccd = b.ccd === undefined ? 'auto' : b.ccd
  const kinematic = boolean(b.kinematic, false, 'body.kinematic')
  if (shape !== 'sphere' && shape !== 'box' && shape !== 'obb') throw new TypeError('Invalid body.shape')
  if (ccd !== 'auto' && typeof ccd !== 'boolean') throw new TypeError('Invalid body.ccd')
  const mass = number(b.mass, kinematic ? 0 : 1, 'body.mass', 0, 1e8)
  if ((mass > 0 && mass < 1e-8) || (kinematic && mass)) throw new RangeError('Invalid body.mass')
  const result = {
    shape, kinematic, mass, ccd,
    velocity: vector(b.velocity, zero4, 'body.velocity'),
    force: vector(b.force, zero4, 'body.force'),
    restitution: number(b.restitution, 0.25, 'body.restitution', 0, 1),
    friction: number(b.friction, 0.35, 'body.friction', 0, 1e4),
    damping: number(b.damping, 0, 'body.damping', 0, 1e4),
    gravityScale: number(b.gravityScale, 1, 'body.gravityScale', -1e4, 1e4),
    sensor: boolean(b.sensor, false, 'body.sensor'),
    enabled: boolean(b.enabled, true, 'body.enabled'),
    group: integer(b.group, 1, 'body.group', -2147483648, 2147483647),
    mask: integer(b.mask, -1, 'body.mask', -2147483648, 2147483647),
  }
  const extents = (item.halfExtents ?? ones).map(x => x * item.scale)
  if (shape === 'box' || shape === 'obb') {
    if (b.radius !== undefined) throw new TypeError('A box cannot specify body.radius')
    result.halfExtents = vector(b.halfExtents, extents, 'body.halfExtents', 1e-8, 1e9)
  } else {
    if (b.halfExtents !== undefined) throw new TypeError('A sphere cannot specify body.halfExtents')
    const radius = box ? Math.hypot(...extents) : item.scale
    result.radius = number(b.radius, radius, 'body.radius', 1e-8, 1e9)
  }
  return result
}

function readObject(data) {
  const o = checkedObject(data, objectKeys, 'object')
  const id = o.id
  if (typeof id !== 'string' || !id.trim() || id.length > 96 || /[\x00-\x1f\x7f]/.test(id)) {
    throw new TypeError('Invalid object.id')
  }
  const mesh = o.mesh === undefined ? 'tesseract' : o.mesh
  if (!geometryTypes.has(mesh)) throw new TypeError('Unknown mesh')
  const position = vector(o.position, zero4, 'position')
  const rotation = vector(o.rotation, zero6, 'rotation')
  const item = {
    id, mesh, position, rotation,
    previousPosition: vector(o.previousPosition, position, 'previousPosition'),
    previousRotation: vector(o.previousRotation, rotation, 'previousRotation'),
    spin: vector(o.spin, zero6, 'spin', -1e5, 1e5),
    scale: number(o.scale, 1, 'scale', 1e-4, 1e4),
    visible: boolean(o.visible, true, 'visible'),
    color: integer(o.color, 0xab95ff, 'color', 0, 0xffffff),
    opacity: number(o.opacity, 1, 'opacity', 0, 1),
    faceOpacity: number(o.faceOpacity, 0.055, 'faceOpacity', 0, 1),
    lineWidth: number(o.lineWidth, 1.35, 'lineWidth', 0, 128),
    lineOpacity: number(o.lineOpacity, 1, 'lineOpacity', 0, 1),
    pointSize: number(o.pointSize, 0, 'pointSize', 0, 256),
    glow: number(o.glow, 0, 'glow', 0, 256),
  }
  if (mesh === 'box4') item.halfExtents = vector(o.halfExtents, ones, 'halfExtents', 1e-4, 1e4)
  else if (o.halfExtents !== undefined) throw new TypeError('Only box4 accepts mesh halfExtents')
  item.body = readBody(o.body, item)
  return item
}

function checkBudget(cost, bodies) {
  if (cost > maxCost || bodies > maxBodies) throw new RangeError('Stage resource budget exceeded')
}

/** Parse and validate before allocating geometry. Returns a detached plain object. */
export function validateStage4(data) {
  if (typeof data === 'string') {
    if (data.length > maxText) throw new RangeError('Stage text too large')
    data = JSON.parse(data)
  }
  const root = checkedObject(data, rootKeys, 'stage')
  const version = integer(root.version, 1, 'version', 1, 1)
  const tick = integer(root.tick, 0, 'tick', 0, Number.MAX_SAFE_INTEGER)
  const time = number(root.time, 0, 'time', 0)
  const gravity = vector(root.gravity, zero4, 'gravity', -1e6, 1e6)
  const camera = readCamera(root.camera)
  const list = root.objects === undefined ? [] : root.objects
  if (!Array.isArray(list) || list.length > maxCost) throw new RangeError('Invalid stage.objects array')
  const ids = new Set(), objects = []
  let cost = 0, bodies = 0
  for (let i = 0; i < list.length; i++) {
    const obj = readObject(list[i])
    if (ids.has(obj.id)) throw new RangeError('Duplicate object.id')
    ids.add(obj.id)
    cost += geometryTypes.get(obj.mesh)[1]
    if (obj.body) bodies++
    checkBudget(cost, bodies)
    objects.push(obj)
  }
  return { version, tick, time, gravity, camera, objects }
}

/** Six plane angles in XY, XZ, XW, YZ, YW, ZW order, in radians. */
export class Transform4 {
  constructor({ position = zero4, rotation = zero6, previousPosition = position,
    previousRotation = rotation, spin = zero6, scale = 1 } = {}) {
    this.position = new Float64Array(vector(position, zero4, 'position'))
    this.previousPosition = new Float64Array(vector(previousPosition, zero4, 'previousPosition'))
    this.rotation = new Float64Array(vector(rotation, zero6, 'rotation'))
    this.previousRotation = new Float64Array(vector(previousRotation, zero6, 'previousRotation'))
    this.spin = new Float64Array(vector(spin, zero6, 'spin'))
    this.scale = number(scale, 1, 'scale', 1e-4, 1e4)
    this.matrix = rotation4(this.rotation)
    this.displayPosition = this.position.slice()
    this._angles = this.rotation.slice()
  }

  teleport(position) {
    this.position.set(vector(position, zero4, 'position'))
    this.previousPosition.set(this.position)
    return this
  }

  snapshot() {
    this.previousPosition.set(this.position)
    this.previousRotation.set(this.rotation)
    return this
  }

  advance(dt) {
    const r = this.rotation, spin = this.spin
    for (let i = 0; i < 6; i++) r[i] += spin[i] * dt
    return this
  }

  // Interpolate the six unwrapped angles before recomposing an orthogonal
  // matrix. Linear interpolation of matrix entries would distort the mesh.
  sample(alpha = 1) {
    const p = this.position, last = this.previousPosition
    const r = this.rotation, before = this.previousRotation
    const display = this.displayPosition, angles = this._angles
    let dirty = false
    for (let i = 0; i < 4; i++) {
      display[i] = alpha === 1 ? p[i] : last[i] + (p[i] - last[i]) * alpha
    }
    for (let i = 0; i < 6; i++) {
      const value = alpha === 1 ? r[i] : before[i] + (r[i] - before[i]) * alpha
      if (angles[i] !== value) dirty = true
      angles[i] = value
    }
    if (dirty) rotation4(angles, this.matrix)
    return this
  }

  toJSON() {
    return {
      position: Array.from(this.position), previousPosition: Array.from(this.previousPosition),
      rotation: Array.from(this.rotation), previousRotation: Array.from(this.previousRotation),
      spin: Array.from(this.spin), scale: this.scale,
    }
  }
}

function saveBody(body) {
  if (!body) return null
  const result = {}
  for (const name of bodyKeys) {
    if (name === 'radius' && body.shape !== 'sphere') continue
    if (name === 'halfExtents' && body.shape === 'sphere') continue
    const value = body[name]
    result[name] = ArrayBuffer.isView(value) ? Array.from(value) : value
  }
  return result
}

/** Ordered bridge between ECS systems, World4, Camera4, and the mesh renderer. */
export class Stage4 {
  constructor(data = {}) {
    const config = validateStage4(data)
    this.scene = new Scene()
    this.scene.tick = config.tick
    this.world = new World4({ gravity: config.gravity })
    this.world.time = config.time
    this.camera = new Camera4(config.camera)
    this.camera.position = new Float64Array(config.camera.position)
    if (config.camera.view) this.camera.view = new Float64Array(config.camera.view)
    this._objects = new Map()
    this._assets = new Map()
    this._cost = 0
    this.disposed = false
    for (const spec of config.objects) this._insert(spec)
  }

  static fromJSON(data) { return new Stage4(data) }

  get size() { return this._objects.size }
  get tick() { return this.scene.tick }
  get time() { return this.world.time }
  get(id) { return this._objects.get(id) }
  [Symbol.iterator]() { return this._objects.values() }

  _assertAlive() {
    if (this.disposed) throw new Error('Stage4 disposed')
  }

  add(data) {
    this._assertAlive()
    const spec = readObject(data)
    if (this._objects.has(spec.id)) throw new RangeError('Duplicate object.id')
    checkBudget(this._cost + geometryTypes.get(spec.mesh)[1], this.world.bodies.length + Number(!!spec.body))
    return this._insert(spec)
  }

  _insert(spec) {
    const { id, mesh, halfExtents, visible, color, opacity, lineWidth, pointSize,
      glow, faceOpacity, lineOpacity } = spec
    const key = halfExtents ? mesh + ':' + halfExtents.join(',') : mesh
    let asset = this._assets.get(key)
    if (!asset) {
      const make = geometryTypes.get(mesh)[0]
      asset = { key, geometry: make(halfExtents), refs: 0 }
      this._assets.set(key, asset)
    }
    const transform = new Transform4(spec)
    const material = { color, opacity, lineWidth, pointSize, glow, faceOpacity, lineOpacity }
    const components = { transform, material, geometry: asset.geometry, id }
    let body = null
    if (spec.body) {
      body = this.world.add({ ...spec.body, position: spec.position, userData: id })
      // Only the six authored angles define an OBB pose. The render matrix
      // may later be interpolated and must never alias the collision frame.
      if (body.obb) body.matrix.set(transform.matrix)
      body.previousPosition.set(spec.previousPosition)
      body.force.set(spec.body.force)
      transform.position = body.position
      transform.previousPosition = body.previousPosition
      components.body = body
    }
    const entity = this.scene.create(components)
    const options = { matrix: transform.matrix, position: transform.displayPosition, scale: spec.scale }
    const object = { id, entity, mesh, halfExtents, visible, transform, material, body,
      geometry: asset.geometry, _asset: asset, _options: options }
    asset.refs++
    this._cost += geometryTypes.get(mesh)[1]
    this._objects.set(id, object)
    return object
  }

  remove(id) {
    this._assertAlive()
    const object = this._objects.get(id)
    if (!object) return false
    if (object.body) this.world.remove(object.body)
    this.scene.destroy(object.entity)
    if (--object._asset.refs === 0) this._assets.delete(object._asset.key)
    this._cost -= geometryTypes.get(object.mesh)[1]
    return this._objects.delete(id)
  }

  step(dt = this.world.fixedDt) {
    this._assertAlive()
    number(dt, 0, 'dt', 0, 1)
    for (const obj of this._objects.values()) obj.transform.snapshot()
    this.scene.update(dt)
    for (const obj of this._objects.values()) {
      const t = obj.transform.advance(dt)
      // A fixed orientation for the entire translation sweep of this tick.
      // rotation4 writes a trusted orthonormal basis without a temporary.
      if (obj.body?.obb) rotation4(t.rotation, obj.body.matrix)
    }
    return this.world.step(dt)
  }

  // Draw within an existing renderer.begin/end pair, in insertion order.
  draw(renderer, alpha = 1) {
    this._assertAlive()
    number(alpha, 1, 'alpha', 0, 1)
    for (const obj of this._objects.values()) {
      if (!obj.visible || obj.material.opacity <= 0) continue
      const options = obj._options, material = obj.material
      options.scale = obj.transform.sample(alpha).scale
      options.color = material.color
      options.opacity = material.opacity
      options.lineWidth = material.lineWidth
      options.lineOpacity = material.lineOpacity
      options.faceOpacity = material.faceOpacity
      options.pointSize = material.pointSize
      options.glow = material.glow
      renderer.mesh(obj.geometry, options)
    }
    return this
  }

  render(renderer, camera = this.camera, alpha = 1) {
    this._assertAlive()
    number(alpha, 1, 'alpha', 0, 1)
    renderer.begin(camera)
    this.draw(renderer, alpha)
    return renderer.end()
  }

  toJSON() {
    this._assertAlive()
    const camera = {}
    for (const key of cameraKeys) camera[key] = this.camera[key]
    const objects = []
    for (const obj of this._objects.values()) {
      const data = { id: obj.id, mesh: obj.mesh, visible: obj.visible, ...obj.transform.toJSON(),
        ...obj.material, body: saveBody(obj.body) }
      if (obj.halfExtents) data.halfExtents = obj.halfExtents.slice()
      objects.push(data)
    }
    // Validate mutable live fields before handing the caller a save that
    // could otherwise fail to load or silently map NaN to null.
    return validateStage4({ version: 1, tick: this.tick, time: this.time,
      gravity: this.world.gravity, camera, objects })
  }

  clear() {
    this._assertAlive()
    this.scene.clear()
    this.scene.tick = 0
    this.world.clear()
    this._objects.clear()
    this._assets.clear()
    this._cost = 0
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    try {
      this.scene.dispose()
    } finally {
      this.world.clear()
      this._objects.clear()
      this._assets.clear()
      this._cost = 0
    }
  }
}
