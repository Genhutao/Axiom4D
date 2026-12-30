// Axiom4D translation-only dynamics. Distances, time and impulses are in world units.
// Every collision uses the full x,y,z,w metric, independently of the viewing slice.
import { RoundedPair4 } from './internal/rounded.js'
import { OBB4 } from './obb.js'

const ZERO = [0, 0, 0, 0]
const HALF = [0.5, 0.5, 0.5, 0.5]
const MISS = Infinity
const ROUND = 32 * Number.EPSILON

function finite(value, name, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(name + ' is out of range')
  }
  return value
}

function count(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(name + ' must be a positive integer')
  return value
}

function check4(v, name, min = -Infinity) {
  if (!v || v.length !== 4) throw new TypeError(name + ' requires [x, y, z, w]')
  for (let i = 0; i < 4; i++) finite(v[i], name, min)
  return v
}

function vector(v, name, min) {
  return new Float64Array(check4(v, name, min))
}

export class Body4 {
  constructor({
    shape = 'sphere', radius = 0.5, halfExtents = HALF, position = ZERO, velocity = ZERO,
    mass = 1, kinematic = false, restitution = 0.25, friction = 0.35, damping = 0,
    gravityScale = 1, sensor = false, group = 1, mask = -1, enabled = true,
    ccd = 'auto', userData = null, matrix,
  } = {}) {
    if (shape !== 'sphere' && shape !== 'box' && shape !== 'obb') throw new TypeError('Unknown shape: ' + shape)
    if (ccd !== 'auto' && ccd !== true && ccd !== false) throw new TypeError('Invalid ccd mode')
    this.id = 0
    this._world = null
    this.shape = shape
    this.obb = shape === 'obb' ? new OBB4({ center: position, halfExtents, matrix }) : null
    this.matrix = this.obb ? this.obb.matrix : null
    this._obbBounds = this.obb ? new Float64Array(4) : null
    this.halfExtents = this.obb ? this.obb.halfExtents :
      shape === 'box' ? vector(halfExtents, 'halfExtents', Number.MIN_VALUE) : new Float64Array(4)
    this._radius = 0
    if (shape === 'sphere') this.radius = radius
    this.position = this.obb ? this.obb.center : vector(position, 'position')
    this.previousPosition = this.position.slice()
    this.velocity = vector(velocity, 'velocity')
    this.force = new Float64Array(4)
    this.kinematic = Boolean(kinematic)
    this.mass = this.kinematic ? 0 : mass
    this.restitution = finite(restitution, 'restitution', 0, 1)
    this.friction = finite(friction, 'friction', 0)
    this.damping = finite(damping, 'damping', 0)
    this.gravityScale = finite(gravityScale, 'gravityScale')
    this.sensor = Boolean(sensor)
    this.group = group | 0
    this.mask = mask | 0
    this.enabled = Boolean(enabled)
    this.ccd = ccd
    this.userData = userData
    this._min = new Float64Array(4)
    this._max = new Float64Array(4)
    this._key = 0
    this._fast = false
    this._ccdTime = 0
    this._ccdVersion = 0
    this._ccdSlot = -1
    this._ccdDirty = false
  }

  get radius() { return this._radius }
  set radius(value) {
    if (this.shape !== 'sphere') throw new TypeError('Only spheres have a radius')
    this._radius = finite(value, 'radius', Number.MIN_VALUE)
    this.halfExtents.fill(value)
  }

  get mass() { return this._mass }
  set mass(value) {
    if (this.kinematic && value !== 0) throw new RangeError('Kinematic bodies have zero mass')
    finite(value, 'mass', 0)
    this.invMass = value === 0 ? 0 : finite(1 / value, 'inverse mass')
    this._mass = value
  }

  teleport(position) {
    this.position.set(check4(position, 'position'))
    this.previousPosition.set(position)
    return this
  }

  setOrientation(matrix) {
    if (!this.obb) throw new TypeError('Only oriented boxes have an orientation')
    this.obb.setOrientation(matrix)
    return this
  }

  applyImpulse(impulse) {
    check4(impulse, 'impulse')
    for (let i = 0; i < 4; i++) this.velocity[i] += impulse[i] * this.invMass
    return this
  }

  applyForce(force) {
    check4(force, 'force')
    for (let i = 0; i < 4; i++) this.force[i] += force[i]
    return this
  }

  interpolate(alpha, out = new Float64Array(4)) {
    for (let i = 0; i < 4; i++) out[i] = this.previousPosition[i] + alpha * (this.position[i] - this.previousPosition[i])
    return out
  }
}

// Preserve the fast local kernel for all sphere/AABB pairs. Only contacts
// involving an oriented shape require a change of basis or the 56-axis SAT.
class Pair extends RoundedPair4 {
  constructor() {
    super()
    this._delta = new Float64Array(4)
    this._proxy = null
  }

  touching(a, b) {
    return a.obb || b.obb ? this._oriented(a, b, 0, true) !== MISS : this.overlap()
  }

  impact(a, b, limit) {
    return a.obb || b.obb ? this._oriented(a, b, limit, false) : this.cast(limit)
  }

  _oriented(a, b, limit, discrete) {
    // Turn either partner into the reference frame. Pair.n is always B→A,
    // whereas OBB4 methods report normals from their box toward the query.
    const box = b.obb || a.obb
    const moving = b.obb ? a : b
    const sign = b.obb ? 1 : -1
    const delta = this._delta
    let normal, time = 0
    if (moving.radius > 0 || moving.halfExtents[0] === 0) {
      if (discrete) {
        const hit = box.intersectSphere(moving.position, moving.radius)
        if (!hit) return MISS
        normal = hit.normal
        this.depth = hit.depth
      } else {
        for (let k = 0; k < 4; k++) delta[k] = sign * this.v[k]
        const hit = box._castInterval(moving.position, delta, moving.radius, limit)
        if (!hit) return MISS
        time = hit.time
        normal = hit.n
        this.depth = hit.depth
      }
    } else {
      let other = moving.obb
      if (!other) {
        // An AABB is an OBB with identity axes. Reuse the proxy for queries.
        if (!this._proxy) this._proxy = new OBB4()
        other = this._proxy
        other.center.set(moving.position)
        other.halfExtents.set(moving.halfExtents)
      }
      if (!discrete) for (let k = 0; k < 4; k++) delta[k] = sign * limit * this.v[k]
      const hit = discrete ? box.intersect(other) : box.sweepBox(other, delta)
      if (!hit) return MISS
      if (!discrete) time = limit * hit.fraction
      normal = hit.normal
      this.depth = hit.depth
    }
    for (let k = 0; k < 4; k++) this.n[k] = sign * normal[k]
    return time
  }
}

function motion(body) {
  return body.invMass || body.kinematic ? body.velocity : ZERO
}

function compareMin(a, b) { return (a._key - b._key) || (a.id - b.id) }

// Cheap, allocation-free lower-bound check before an exact query. The
// direction can be zero on any subset of axes, including an infinite ray.
function inRange(body, origin, radius, halfExtents, velocity, limit) {
  const p = body.position, h = body.obb ? body.obb.bounds(body._obbBounds) : body.halfExtents
  for (let k = 0; k < 4; k++) {
    const gap = p[k] - origin[k]
    const size = (h[k] + radius + halfExtents[k]) * (1 + 2 * ROUND)
    if (Math.abs(gap) <= size) continue
    const speed = gap < 0 ? -velocity[k] : velocity[k]
    if (speed <= 0 || Math.abs(gap) - size > speed * limit) return false
  }
  return true
}

function normalSpeed(v, n) { return v[0]*n[0] + v[1]*n[1] + v[2]*n[2] + v[3]*n[3] }

// Keep an absolute time per trajectory so an unrelated impact doesn't require
// advancing every other body or repeatedly rounding their positions.
function moveTo(body, time) {
  const dt = time - body._ccdTime
  if (dt <= 0 || (!body.invMass && !body.kinematic)) return
  if (body.kinematic) {
    for (let k = 0; k < 4; k++) body.position[k] = body.previousPosition[k] + time * body.velocity[k]
  } else {
    for (let k = 0; k < 4; k++) body.position[k] += dt * body.velocity[k]
  }
  body._ccdTime = time
}

// Single normal impulse with Coulomb friction in the 3D tangent space.
function solve(a, b, pair, threshold, slop) {
  const { n, v, depth } = pair
  const ia = a.invMass, ib = b.invMass
  const sum = ia + ib
  const speed = normalSpeed(v, n)
  const push = depth > slop ? (depth - slop) * 0.85 / sum : 0
  if (speed >= 0 && !push) return false
  const bounce = speed < -threshold ? Math.max(a.restitution, b.restitution) : 0
  const impulse = -(1 + bounce) * Math.min(0, speed) / sum
  let drag = 0
  if (impulse && a.friction && b.friction) {
    let tangent2 = 0
    for (let k = 0; k < 4; k++) {
      const tangent = v[k] - speed * n[k]
      tangent2 += tangent * tangent
    }
    if (tangent2 > 0) drag = Math.min(1 / sum, Math.sqrt(a.friction * b.friction / tangent2) * impulse)
  }
  for (let k = 0; k < 4; k++) {
    const change = impulse * n[k] - drag * (v[k] - speed * n[k])
    a.velocity[k] += ia * change
    b.velocity[k] -= ib * change
    a.position[k] += ia * push * n[k]
    b.position[k] -= ib * push * n[k]
  }
  return true
}

function resetStats(stats) {
  stats.steps = 0
  stats.candidates = 0
  stats.contacts = 0
  stats.ccdPasses = 0
  stats.ccdBatches = 0
  stats.ccdImpacts = 0
  stats.ccdQueuePeak = 0
  stats.ccdDiscarded = 0
  stats.ccdOverflows = 0
  stats.ccdQueueOverflows = 0
  stats.ccdClippedTime = 0
  stats.droppedTime = 0
  return stats
}

export class World4 {
  constructor({
    gravity = ZERO, fixedDt = 1 / 120, maxSubsteps = 12, iterations = 5,
    maxEvents = 24, maxPendingEvents = 65536, bounceThreshold = 0.2, slop = 1e-7,
  } = {}) {
    this.gravity = vector(gravity, 'gravity')
    this.fixedDt = finite(fixedDt, 'fixedDt', Number.MIN_VALUE)
    this.maxSubsteps = count(maxSubsteps, 'maxSubsteps')
    this.iterations = count(iterations, 'iterations')
    this.maxEvents = count(maxEvents, 'maxEvents')
    this.maxPendingEvents = count(maxPendingEvents, 'maxPendingEvents')
    this.bounceThreshold = finite(bounceThreshold, 'bounceThreshold', 0)
    this.slop = finite(slop, 'slop', 0)
    this.time = 0
    this.accumulator = 0
    this.bodies = []
    this.contacts = []
    this.stats = resetStats({})
    this._nextId = 1
    this._order = []
    this._pairs = []
    this._ccd = null
    this._seen = new Map()
    this._pool = []
    this._pair = new Pair()
    this._queryPair = new Pair()
    this._sum = new Float64Array(4)
    this._sum2 = new Float64Array(4)
    this._width = new Float64Array(4)
  }

  add(options = {}) {
    const b = options instanceof Body4 ? options : new Body4(options)
    if (b._world) throw new Error('Body already belongs to a world')
    b._world = this
    b.id = this._nextId++
    b.previousPosition.set(b.position)
    this.bodies.push(b)
    this._order.push(b)
    return b
  }

  remove(body) {
    if (!body || body._world !== this) return false
    this.bodies.splice(this.bodies.indexOf(body), 1)
    this._order.splice(this._order.indexOf(body), 1)
    body._world = null
    return true
  }

  clear() {
    for (const b of this.bodies) b._world = null
    this.bodies.length = this._order.length = this._pairs.length = this._pool.length = 0
    this.accumulator = this.time = 0
    this._nextId = 1
    this._ccd = null
    this._begin()
  }

  _begin() {
    resetStats(this.stats)
    this._seen.clear()
    for (const c of this.contacts) c.a = c.b = null
    this.contacts.length = 0
  }

  // Advance exactly once. Use advance() for an unsteady render clock.
  step(dt = this.fixedDt) {
    finite(dt, 'dt', 0)
    this._begin()
    this._tick(dt)
    if (dt > 0) this._clearForces()
    return this.contacts
  }

  advance(realDt) {
    finite(realDt, 'realDt', 0)
    this._begin()
    const dt = this.fixedDt
    const elapsed = this.accumulator + realDt
    const due = Math.floor(elapsed / dt + 1e-10)
    const steps = Math.min(due, this.maxSubsteps)
    if (Number.isSafeInteger(due)) {
      this.stats.droppedTime = (due - steps) * dt
      this.accumulator = Math.max(0, elapsed - due * dt)
    } else {
      this.accumulator = elapsed % dt
      this.stats.droppedTime = elapsed - this.accumulator - steps * dt
    }
    for (let i = 0; i < steps; i++) this._tick(dt)
    if (steps) this._clearForces()
    return this.accumulator / dt
  }

  _clearForces() {
    for (const b of this.bodies) b.force.fill(0)
  }

  _tick(dt) {
    this.stats.steps++
    let fast = false
    for (const b of this.bodies) {
      if (!b.enabled) continue
      b.previousPosition.set(b.position)
      if (b.invMass) {
        const drag = b.damping ? Math.exp(-b.damping * dt) : 1
        for (let k = 0; k < 4; k++) {
          const acceleration = this.gravity[k] * b.gravityScale + b.force[k] * b.invMass
          b.velocity[k] = (b.velocity[k] + dt * acceleration) * drag
        }
      }
      if (this._isFast(b, dt)) fast = true
    }
    if (fast && dt > 0) this._continuous(dt)
    else this._move(dt)
    this.time += dt
    this._discrete()
    this._pairs.length = 0
  }

  _isFast(b, dt) {
    b._fast = false
    if ((!b.invMass && !b.kinematic) || !b.ccd) return false
    if (b.ccd === true) return (b._fast = true)
    let speed2 = 0, size = Infinity
    for (let k = 0; k < 4; k++) {
      speed2 += b.velocity[k] * b.velocity[k]
      size = Math.min(size, b.halfExtents[k])
    }
    return (b._fast = speed2 * dt * dt > 0.25 * size * size)
  }

  _move(dt) {
    for (const b of this.bodies) {
      if (!b.enabled || (!b.invMass && !b.kinematic)) continue
      for (let k = 0; k < 4; k++) b.position[k] += dt * b.velocity[k]
    }
  }

  // Sweep-and-prune along the axis with the largest spread relative to
  // average width. Sorting last frame's order favors coherent motion.
  _broadphase(dt) {
    const { _sum: sum, _sum2: sum2, _width: width, _order: order, _pairs: pairs } = this
    sum.fill(0); sum2.fill(0); width.fill(0)
    pairs.length = 0
    let count = 0
    for (const b of order) {
      if (!b.enabled) { b._key = Infinity; continue }
      count++
      const v = motion(b)
      const bounds = b.obb ? b.obb.bounds(b._obbBounds) : b.halfExtents
      for (let k = 0; k < 4; k++) {
        const move = dt * v[k]
        const half = (bounds[k] + Math.abs(move) * 0.5) * (1 + 2 * ROUND)
        const center = b.position[k] + move * 0.5
        b._min[k] = center - half
        b._max[k] = center + half
        sum[k] += center
        sum2[k] += center * center
        width[k] += half
      }
    }
    if (count < 2) return
    let axis = 0, best = -1
    for (let k = 0; k < 4; k++) {
      const score = (count * sum2[k] - sum[k] * sum[k]) / (width[k] * width[k])
      if (score > best) { axis = k; best = score }
    }
    for (const b of order) if (b.enabled) b._key = b._min[axis]
    order.sort(compareMin)
    const k1 = (axis + 1) & 3, k2 = (axis + 2) & 3, k3 = (axis + 3) & 3
    for (let i = 0; i < count - 1; i++) {
      const a = order[i]
      const lo = a._min, hi = a._max, edge = hi[axis]
      for (let j = i + 1; j < count; j++) {
        const b = order[j]
        if (b._key > edge) break
        if (hi[k1] < b._min[k1] || lo[k1] > b._max[k1] ||
            hi[k2] < b._min[k2] || lo[k2] > b._max[k2] ||
            hi[k3] < b._min[k3] || lo[k3] > b._max[k3]) continue
        if (dt && !a._fast && !b._fast) continue
        if (!(a.mask & b.group) || !(b.mask & a.group)) continue
        if (!a.invMass && !b.invMass && !a.sensor && !b.sensor) continue
        if (a.id < b.id) pairs.push(a, b)
        else pairs.push(b, a)
      }
    }
    this.stats.candidates += pairs.length / 2
  }

  _record(a, b, time, continuous) {
    const key = b.id < 67108864 ? a.id * 67108864 + b.id : a.id + '/' + b.id
    const pair = this._pair
    let c = this._seen.get(key)
    if (c) {
      if (pair.depth > c.depth) c.depth = pair.depth
      return
    }
    const index = this.contacts.length
    if (index === this._pool.length) {
      this._pool.push({ a: null, b: null, normal: new Float64Array(4), depth: 0, sensor: false, time: 0, continuous: false })
    }
    c = this._pool[index]
    c.a = a; c.b = b
    for (let k = 0; k < 4; k++) c.normal[k] = -pair.n[k] || 0
    c.depth = pair.depth
    c.sensor = a.sensor || b.sensor
    c.time = time
    c.continuous = continuous
    this._seen.set(key, c)
    this.contacts.push(c)
    this.stats.contacts++
  }

  _discrete() {
    this._broadphase(0)
    const pair = this._pair, pairs = this._pairs
    for (let pass = 0; pass < this.iterations; pass++) {
      let changed = false
      for (let i = 0; i < pairs.length; i += 2) {
        const a = pairs[i], b = pairs[i + 1]
        if (pass && (a.sensor || b.sensor)) continue
        pair.set(a, b, motion(a), motion(b))
        if (!pair.touching(a, b)) continue
        this._record(a, b, this.time, false)
        if (!a.sensor && !b.sensor && solve(a, b, pair, this.bounceThreshold, this.slop)) changed = true
      }
      if (!changed) break
    }
  }

  _continuous(dt) {
    this.stats.ccdPasses++
    this._broadphase(dt)
    if (!this._pairs.length) { this._move(dt); return }
    if (!this._ccd) this._ccd = new ContinuousStep(this)
    this._ccd.run(dt)
  }

  raycast(origin, direction, maxDistance = Infinity, options) {
    const v = vector(direction, 'direction')
    const length = Math.hypot(v[0], v[1], v[2], v[3])
    if (!length) throw new RangeError('Ray direction must be nonzero')
    if (maxDistance !== Infinity) finite(maxDistance, 'maxDistance', 0)
    for (let k = 0; k < 4; k++) v[k] /= length
    return this._query(origin, 0, ZERO, v, maxDistance, options)
  }

  sweepSphere(origin, radius, delta, options) {
    finite(radius, 'radius', 0)
    check4(delta, 'delta')
    return this._query(origin, radius, ZERO, delta, 1, options)
  }

  overlapSphere(center, radius, options) {
    finite(radius, 'radius', 0)
    return this._query(center, radius, ZERO, ZERO, 0, options)
  }

  overlapBox(center, halfExtents, options) {
    check4(halfExtents, 'halfExtents', Number.MIN_VALUE)
    return this._query(center, 0, halfExtents, ZERO, 0, options)
  }

  overlapOBB(box, options) {
    if (!(box instanceof OBB4)) throw new TypeError('Expected an OBB4')
    return this._query(box.center, 0, box.halfExtents, ZERO, 0, options, box)
  }

  sweepOBB(box, delta, options) {
    if (!(box instanceof OBB4)) throw new TypeError('Expected an OBB4')
    return this._query(box.center, 0, box.halfExtents, check4(delta, 'delta'), 1, options, box)
  }

  _query(origin, radius, halfExtents, velocity, limit, {
    ignore = null, includeSensors = false, mask = -1, filter = null,
  } = {}, obb = null) {
    const shape = { position: check4(origin, 'origin'), radius, halfExtents, obb }
    const bounds = obb ? obb.bounds() : halfExtents
    const collect = velocity === ZERO
    const results = collect ? [] : null
    const pair = filter ? new Pair() : this._queryPair // allow nested filter callbacks
    const normal = new Float64Array(4)
    let best = limit, body = null, depth = 0
    for (const b of this.bodies) {
      if (b === ignore || !b.enabled || (!includeSensors && b.sensor) || !(mask & b.group) || (filter && !filter(b))) continue
      if (!inRange(b, origin, radius, bounds, velocity, best)) continue
      pair.set(shape, b, velocity, ZERO)
      if (collect) {
        if (pair.touching(shape, b)) results.push(b)
        continue
      }
      const t = pair.impact(shape, b, best)
      if (t === MISS || (body && t >= best)) continue
      best = t; body = b
      depth = pair.depth
      normal.set(pair.n)
    }
    if (collect) return results
    if (!body) return null
    const center = new Float64Array(4)
    for (let k = 0; k < 4; k++) center[k] = origin[k] + best * velocity[k]
    const distance = best * Math.hypot(velocity[0], velocity[1], velocity[2], velocity[3])
    const fraction = limit ? best / limit : 0
    if (obb) return { body, center, normal, distance, fraction, depth }
    const point = new Float64Array(4)
    for (let k = 0; k < 4; k++) point[k] = center[k] - radius * normal[k]
    return { body, center, point, normal, distance, fraction, depth }
  }
}

// Min-heap of predicted impacts. Stable ID ties make a given initial state
// independent of the sweep axis, object pool order and broadphase traversal.
function earlier(a, b) {
  if (a.time !== b.time) return a.time < b.time
  return a.a.id !== b.a.id ? a.a.id < b.a.id : a.b.id < b.b.id
}

function stale(event) {
  return event.va !== event.a._ccdVersion || event.vb !== event.b._ccdVersion
}

function down(heap, i, event) {
  for (let child = i * 2 + 1; child < heap.length; child = i * 2 + 1) {
    if (child + 1 < heap.length && earlier(heap[child + 1], heap[child])) child++
    if (!earlier(heap[child], event)) break
    heap[i] = heap[child]
    i = child
  }
  heap[i] = event
}

function popImpact(heap) {
  const first = heap[0], last = heap.pop()
  if (heap.length) down(heap, 0, last)
  return first
}

// A compact refittable tree above the sweep-and-prune order. Each node stores
// four minima followed by four maxima. Only changed paths need a second query.
function joinBounds(tree, node) {
  const parent = node * 8, left = parent * 2, right = left + 8
  for (let k = 0; k < 4; k++) {
    tree[parent + k] = Math.min(tree[left + k], tree[right + k])
    tree[parent + k + 4] = Math.max(tree[left + k + 4], tree[right + k + 4])
  }
}

function markChanged(body, list) {
  if (!body.invMass || body._ccdDirty) return
  body._ccdDirty = true
  list.push(body)
}

class ContinuousStep {
  constructor(world) {
    this.world = world
    this.heap = []
    this.pool = []
    this.dirty = []
    this.tree = null
    this.stack = new Uint32Array(64)
    this.base = 0
    this.size = 0
    this.duration = 0
  }

  run(dt) {
    const world = this.world, order = world._order
    this.duration = dt
    this.size = this.base = 0
    for (const body of order) {
      if (!body.enabled) break
      body._ccdTime = body._ccdVersion = 0
      body._ccdSlot = this.size++
      body._ccdDirty = false
    }
    const stop = this._process()
    if (stop < dt) {
      // Never fly through an untested remainder on overflow. Preserve
      // velocities for the next tick and publish the clipped motion time.
      world.stats.ccdOverflows++
      world.stats.ccdClippedTime += dt - stop
    }
    for (let i = 0; i < this.size; i++) moveTo(order[i], stop)
    while (this.heap.length) this._release(this.heap.pop())
    this.dirty.length = 0
  }

  _release(event) {
    event.a = event.b = null
    this.pool.push(event)
  }

  _compact() {
    const heap = this.heap
    let count = 0
    for (const event of heap) {
      if (stale(event)) this._release(event)
      else heap[count++] = event
    }
    this.world.stats.ccdDiscarded += heap.length - count
    heap.length = count
    for (let i = (count >> 1) - 1; i >= 0; i--) down(heap, i, heap[i])
  }

  // Schedule both solid contacts and sensors. A bounce invalidates every
  // later prediction along the old trajectory, including occluded sensors.
  _schedule(a, b, now) {
    const { world, heap } = this
    const pair = world._pair
    if (now > 0) { moveTo(a, now); moveTo(b, now) }
    pair.set(a, b, motion(a), motion(b))
    const t = pair.impact(a, b, this.duration - now)
    if (t === MISS || (!a.sensor && !b.sensor && normalSpeed(pair.v, pair.n) >= -1e-10)) return true
    if (heap.length >= world.maxPendingEvents) {
      this._compact()
      if (heap.length >= world.maxPendingEvents) {
        world.stats.ccdQueueOverflows++
        return false
      }
    }
    const event = this.pool.pop() || {
      a: null, b: null, va: 0, vb: 0, time: 0, depth: 0, normal: new Float64Array(4),
    }
    event.a = a; event.b = b
    event.va = a._ccdVersion; event.vb = b._ccdVersion
    event.time = Math.min(this.duration, now + t)
    event.depth = pair.depth
    event.normal.set(pair.n)
    let i = heap.length
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!earlier(event, heap[parent])) break
      heap[i] = heap[parent]
      i = parent
    }
    heap[i] = event
    world.stats.ccdQueuePeak = Math.max(world.stats.ccdQueuePeak, heap.length)
    return true
  }

  _process() {
    const { world, heap, dirty, duration } = this
    const { _pair: pair, _pairs: pairs, stats } = world
    for (let i = 0; i < pairs.length; i += 2) {
      if (!this._schedule(pairs[i], pairs[i+1], 0)) return 0
    }
    while (heap.length) {
      const time = heap[0].time
      const cutoff = time + ROUND * duration
      // Defer version changes until all simultaneous constraints have seen
      // the same incoming trajectories. Sequential impulses use live speeds.
      do {
        const event = popImpact(heap)
        if (stale(event)) {
          stats.ccdDiscarded++
          this._release(event)
          continue
        }
        const { a, b } = event
        pair.n.set(event.normal)
        pair.depth = event.depth
        this._release(event)
        world._record(a, b, world.time + time, true)
        if (a.sensor || b.sensor) continue
        if (a._ccdVersion >= world.maxEvents || b._ccdVersion >= world.maxEvents) return time
        moveTo(a, time); moveTo(b, time)
        pair.set(a, b, motion(a), motion(b))
        if (solve(a, b, pair, world.bounceThreshold, world.slop)) {
          stats.ccdImpacts++
          markChanged(a, dirty)
          markChanged(b, dirty)
        }
      } while (heap.length && heap[0].time <= cutoff)
      if (!dirty.length) continue
      stats.ccdBatches++
      if (time >= duration) return duration
      if (!this._reschedule(time)) return time
      for (const body of dirty) body._ccdDirty = false
      dirty.length = 0
    }
    return duration
  }

  _reschedule(now) {
    const { world, dirty, size } = this
    const left = this.duration - now
    world.stats.ccdPasses++
    for (const body of dirty) {
      body._ccdVersion++
      if (!body._fast) world._isFast(body, left)
      const bounds = body.obb ? body._obbBounds : body.halfExtents
      for (let k = 0; k < 4; k++) {
        const step = left * body.velocity[k]
        const p = body.position[k] + step * 0.5
        const h = (bounds[k] + Math.abs(step) * 0.5) * (1 + 2 * ROUND)
        body._min[k] = p - h
        body._max[k] = p + h
      }
    }
    if (size >= 48) {
      if (!this.base || dirty.length * 6 >= size) this._build()
      else for (const body of dirty) {
        const leaf = this.base + body._ccdSlot
        this.tree.set(body._min, leaf * 8)
        this.tree.set(body._max, leaf * 8 + 4)
        for (let node = leaf >> 1; node; node >>= 1) joinBounds(this.tree, node)
      }
    }
    for (const body of dirty) if (!this._visit(body, now)) return false
    return true
  }

  _build() {
    const order = this.world._order
    const base = this.base = 2 ** Math.ceil(Math.log2(this.size))
    if (!this.tree || this.tree.length < base * 16) this.tree = new Float64Array(base * 16)
    const tree = this.tree
    for (let i = 0; i < this.size; i++) {
      const offset = (base + i) * 8
      tree.set(order[i]._min, offset)
      tree.set(order[i]._max, offset + 4)
    }
    for (let i = this.size; i < base; i++) {
      const offset = (base + i) * 8
      tree.fill(Infinity, offset, offset + 4)
      tree.fill(-Infinity, offset + 4, offset + 8)
    }
    for (let node = base - 1; node; node--) joinBounds(tree, node)
  }

  _visit(a, now) {
    const { world, base, stack, tree } = this
    const order = world._order, lo = a._min, hi = a._max
    let index = 0, top = 1
    stack[0] = 1
    while (base ? top : index < this.size) {
      let b
      if (base) {
        const node = stack[--top], q = node * 8
        if (hi[0] < tree[q] || lo[0] > tree[q+4] || hi[1] < tree[q+1] || lo[1] > tree[q+5] ||
            hi[2] < tree[q+2] || lo[2] > tree[q+6] || hi[3] < tree[q+3] || lo[3] > tree[q+7]) continue
        if (node < base) {
          stack[top++] = node * 2 + 1
          stack[top++] = node * 2
          continue
        }
        b = order[node - base]
      } else {
        b = order[index++]
        if (hi[0] < b._min[0] || lo[0] > b._max[0] || hi[1] < b._min[1] || lo[1] > b._max[1] ||
            hi[2] < b._min[2] || lo[2] > b._max[2] || hi[3] < b._min[3] || lo[3] > b._max[3]) continue
      }
      // Two changed bodies are scheduled just once, in increasing ID order.
      if ((b._ccdDirty && b.id <= a.id) || (!a._fast && !b._fast)) continue
      if (!(a.mask & b.group) || !(b.mask & a.group)) continue
      world.stats.candidates++
      if (!(a.id < b.id ? this._schedule(a, b, now) : this._schedule(b, a, now))) return false
    }
    return true
  }
}
