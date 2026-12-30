import test from 'node:test'
import assert from 'node:assert/strict'
import { Body4, World4 } from '../engine/physics.js'
import { OBB4 } from '../engine/obb.js'
import { mat4, rotation4, scale4, transform4 } from '../engine/math.js'

const origin = [0, 0, 0, 0]
const x = [1, 0, 0, 0]
const w = [0, 0, 0, 1]
const alongW = t => [0, 0, 0, t]
const box = { shape: 'box', halfExtents: [1, 1, 1, 1], mass: 0 }

function near(a, b, e = 1e-8) {
  assert.ok(Math.abs(a - b) <= e, a + ' differs from ' + b + ' by more than ' + e)
}

function vectorNear(a, b, e) {
  assert.equal(a.length, b.length)
  for (let k = 0; k < a.length; k++) near(a[k], b[k], e)
}

function rng(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

test('World4 validates shapes, time, malformed coordinates and ownership', () => {
  const world = new World4()
  assert.throws(() => world.add({ shape: '48-cell' }), TypeError)
  assert.throws(() => world.add({ radius: 0 }), RangeError)
  assert.throws(() => world.add({ mass: -1 }), RangeError)
  assert.throws(() => world.add({ position: [0, 0, 0] }), TypeError)
  assert.throws(() => world.add({ velocity: [0, 0, NaN, 0] }), RangeError)
  assert.throws(() => world.add({ shape: 'box', halfExtents: [1, 1, 1, 0] }), RangeError)
  assert.throws(() => new World4({ fixedDt: 0 }), RangeError)
  assert.throws(() => new World4({ maxEvents: 2.5 }), RangeError)
  assert.throws(() => world.advance(-0.1), RangeError)
  assert.throws(() => world.step(NaN), RangeError)
  assert.throws(() => world.raycast(origin, origin), RangeError)
  assert.throws(() => world.sweepSphere(origin, -1, x), RangeError)
  const body = world.add(new Body4())
  assert.throws(() => new World4().add(body), /already/)
  assert.equal(world.remove(body), true)
  assert.equal(world.remove(body), false)
  world.add(body)
  world.add({})
  world.step()
  world.clear()
  assert.equal(world.bodies.length, 0)
  assert.equal(world.contacts.length, 0)
  near(world.time, 0)
  new World4().add(body)
})

test('4D force, impulse, damping and interpolation follow the fixed clock', () => {
  const world = new World4({ fixedDt: 0.1, gravity: [0, -2, 0, 0] })
  const b = world.add({ mass: 2, gravityScale: 0.5 })
  b.applyForce(alongW(20)).applyImpulse([2, 0, 0, 0])
  near(world.advance(0.05), 0.5)
  assert.equal(world.stats.steps, 0)
  near(b.force[3], 20)
  near(world.advance(0.2), 0.5)
  assert.equal(world.stats.steps, 2)
  vectorNear(b.velocity, [1, -0.2, 0, 2])
  vectorNear(b.position, [0.2, -0.03, 0, 0.3])
  vectorNear(b.interpolate(0.5), [0.15, -0.02, 0, 0.2])
  vectorNear(b.force, origin)
  b.teleport(w)
  vectorNear(b.previousPosition, w)
  b.damping = 2
  world.step(0.5)
  near(b.velocity[3], 2 / Math.E)
  const copy = new Float64Array(4)
  assert.equal(b.interpolate(0, copy), copy)
  vectorNear(copy, w)
})

test('advance handles floating-point boundaries and caps catch-up without building debt', () => {
  const world = new World4({ fixedDt: 1 / 120, maxSubsteps: 4 })
  const b = world.add({ velocity: w })
  for (let i = 0; i < 144; i++) world.advance(1 / 144)
  near(world.time, 1)
  near(b.position[3], 1)
  near(world.advance(100.5 / 120), 0.5)
  assert.equal(world.stats.steps, 4)
  near(world.stats.droppedTime, 96 / 120)
  near(world.advance(0), 0.5)
  assert.equal(world.stats.steps, 0)
})

test('W separation excludes false 3D contacts, masks and sensors work from either side', () => {
  const world = new World4()
  const a = world.add({ group: 1, mask: 2, sensor: true })
  const b = world.add({ group: 2, mask: 1, position: alongW(1.001), mass: 0 })
  assert.equal(world.step().length, 0)
  b.position[3] = 0.8
  const [hit] = world.step()
  assert.equal(hit.a, a)
  assert.equal(hit.b, b)
  assert.equal(hit.sensor, true)
  vectorNear(hit.normal, w)
  near(hit.depth, 0.2)
  vectorNear(a.position, origin)
  b.mask = 4
  assert.equal(world.step().length, 0)
  b.mask = 1
  b.enabled = false
  assert.equal(world.step().length, 0)
  b.enabled = true
  a.radius = 0.1
  assert.equal(world.step().length, 0)
  a.radius = 0.5
  world.advance(3 / 120)
  assert.equal(world.contacts.length, 1)
  assert.equal(world.stats.contacts, 1)
})

test('elastic spheres exchange momentum across all axes and conserve kinetic energy', () => {
  const world = new World4()
  const a = world.add({ velocity: [2, 2, 2, 2], mass: 3, restitution: 1, friction: 0 })
  const b = world.add({ position: [1, 1, 1, 1], mass: 1, restitution: 1, friction: 0 })
  world.step(0.4)
  assert.equal(world.contacts.length, 1)
  const hit = world.contacts[0]
  assert.ok(hit.continuous)
  near(hit.time, 0.25)
  vectorNear(hit.normal, [0.5, 0.5, 0.5, 0.5])
  vectorNear(a.velocity, [1, 1, 1, 1])
  vectorNear(b.velocity, [3, 3, 3, 3])
  for (let k = 0; k < 4; k++) {
    near(3 * a.velocity[k] + b.velocity[k], 6)
    near(3 * a.velocity[k] ** 2 + b.velocity[k] ** 2, 12)
  }
})

test('inside-box and coincident-sphere contacts recover along finite unit normals', () => {
  for (const reverse of [true, false]) {
    const world = new World4({ iterations: 10 })
    const ball = new Body4({ position: alongW(0.1) })
    if (reverse) world.add(box)
    world.add(ball)
    if (!reverse) world.add(box)
    world.step(0)
    near(ball.position[3], 1.5, 1e-6)
    vectorNear(world.contacts[0].normal, alongW(reverse ? 1 : -1))
    near(world.contacts[0].depth, 1.4)
  }
  const world = new World4({ iterations: 10 })
  const a = world.add({})
  const b = world.add({})
  world.step(0)
  near(Math.hypot(...world.contacts[0].normal), 1)
  near(Math.abs(a.position[0] - b.position[0]), 1, 1e-6)
})

test('normal response, friction and stable resting contact with W gravity', () => {
  const world = new World4({ gravity: alongW(-9.81) })
  const floor = world.add({ ...box, halfExtents: [8, 8, 8, 0.5], position: alongW(-0.5), friction: 1 })
  const b = world.add({ position: alongW(1), velocity: [0.5, 0.5, 0.5, 0], friction: 1, restitution: 0 })
  for (let i = 0; i < 1200; i++) world.step()
  near(b.position[3], 0.5, 1e-6)
  vectorNear(b.velocity, origin)
  vectorNear(floor.position, alongW(-0.5))
  assert.equal(world.contacts.length, 1)
})

test('kinematic boxes can push dynamic boxes along W and remain unaffected', () => {
  const world = new World4()
  const wall = world.add({ ...box, velocity: alongW(10), kinematic: true, restitution: 0 })
  const block = world.add({ ...box, mass: 2, position: alongW(3), restitution: 0 })
  world.step(0.25)
  near(wall.position[3], 2.5)
  near(block.position[3], 4.5)
  near(wall.velocity[3], 10)
  near(block.velocity[3], 10)
  near(world.contacts[0].time, 0.1)
})

test('fast body detects crossed sensors but does not trigger one behind a thin wall', () => {
  const world = new World4()
  const ball = world.add({ radius: 0.04, velocity: alongW(1200), restitution: 0 })
  const thin = { ...box, halfExtents: [1, 1, 1, 0.001], restitution: 0 }
  const nearGate = world.add({ ...thin, sensor: true, position: alongW(2) })
  const wall = world.add({ ...thin, position: alongW(5) })
  world.add({ ...thin, sensor: true, position: alongW(8) })
  world.step()
  assert.deepEqual(world.contacts.map(c => c.b.id), [nearGate.id, wall.id])
  near(world.contacts[0].time, (2 - 0.041) / 1200)
  near(ball.position[3], 5 - 0.041)
  near(ball.velocity[3], 0)
  assert.equal(world.stats.ccdOverflows, 0)
})

test('one tick can process a chain of continuous collisions', () => {
  const world = new World4({ maxEvents: 8 })
  const b = world.add({ velocity: alongW(10), radius: 0.1, restitution: 1 })
  for (const t of [-2.1, 2.1]) world.add({ ...box, position: alongW(t) })
  world.step(0.65)
  near(b.position[3], -0.5)
  near(b.velocity[3], -10)
  assert.equal(world.stats.ccdOverflows, 0)
  assert.equal(world.contacts.length, 2)
})

test('raycasts normalize direction, handle starts inside, and honor query options', () => {
  const world = new World4()
  const gate = world.add({ sensor: true, position: alongW(1) })
  const ball = world.add({ position: alongW(2), group: 2 })
  const wall = world.add({ ...box, position: alongW(5), group: 4 })
  const hit = world.raycast(origin, alongW(2), 3)
  assert.equal(hit.body, ball)
  near(hit.distance, 1.5)
  near(hit.fraction, 0.5)
  vectorNear(hit.point, alongW(1.5))
  vectorNear(hit.normal, alongW(-1))
  assert.equal(world.raycast(origin, w, 2, { includeSensors: true }).body, gate)
  assert.equal(world.raycast(origin, w, 2, { ignore: ball }), null)
  assert.equal(world.raycast(origin, w, Infinity, { mask: 4 }).body, wall)
  assert.equal(world.raycast(origin, w, Infinity, { filter: b => b === wall }).distance, 4)
  assert.equal(world.raycast([2, 0, 0, 0], w), null)
  const inner = world.raycast(alongW(5), w, 0)
  near(inner.distance, 0)
  near(inner.depth, 1)
  vectorNear(inner.point, alongW(5))
  const tangent = world.raycast([0.5, 0, 0, 0], w, 2)
  assert.equal(tangent.body, ball)
  near(tangent.distance, 2)
  vectorNear(tangent.normal, x)
})

test('sphere sweeps use the rounded 4D Minkowski boundary at hyperbox corners', () => {
  const world = new World4()
  world.add(box)
  const miss = world.sweepSphere([1.75, 1.75, 0, -4], 1, alongW(8))
  assert.equal(miss, null)
  const hit = world.sweepSphere([1.5, 1.5, 1.5, -4], 1, alongW(8))
  near(hit.distance, 2.5)
  near(hit.fraction, 2.5 / 8)
  vectorNear(hit.normal, [0.5, 0.5, 0.5, -0.5])
  vectorNear(hit.point, [1, 1, 1, -1])
  vectorNear(hit.center, [1.5, 1.5, 1.5, -1.5])
  assert.equal(world.sweepSphere([1.5, 1.5, 1.5, -4], 1, alongW(2.49)), null)
  near(world.sweepSphere([1.5, 1.5, 1.5, -4], 1, alongW(2.5)).fraction, 1)
  assert.equal(world.sweepSphere(alongW(2), 0.5, origin), null)
  near(world.sweepSphere(alongW(1.25), 0.5, origin).depth, 0.25)
})

test('overlap queries agree with independently calculated ball and box intersections', () => {
  const world = new World4()
  const ball = world.add({ radius: 0.5 })
  const cube = world.add({ ...box, position: alongW(3) })
  assert.deepEqual(world.overlapSphere(w, 1), [ball, cube])
  assert.deepEqual(world.overlapSphere(alongW(1.2), 0.5), [])
  assert.deepEqual(world.overlapBox(w, [1, 1, 1, 0.5]), [ball])
  assert.deepEqual(world.overlapBox(w, [1, 1, 1, 1]), [ball, cube])
  assert.deepEqual(world.overlapBox(w, [1, 1, 1, 1], { ignore: cube }), [ball])
})

test('seeded broadphase agrees with exhaustive pair checks on every spatial axis', () => {
  const random = rng(1957)
  const vec = fn => Array.from({ length: 4 }, (_, i) => fn(i))
  for (let axis = 0; axis < 4; axis++) {
    const world = new World4()
    for (let i = 0; i < 180; i++) {
      world.add({
        shape: random() < 0.5 ? 'sphere' : 'box', radius: 0.25 + random(),
        position: vec(k => (random() - 0.5) * (k === axis ? 18 : 4)),
        halfExtents: vec(() => 0.25 + random()), sensor: true, enabled: i % 7 !== 0,
      })
    }
    world.step()
    const expected = new Set()
    for (const a of world.bodies) for (const b of world.bodies) {
      if (a.id >= b.id || !a.enabled || !b.enabled) continue
      const gap = vec(k => Math.max(0, Math.abs(a.position[k] - b.position[k]) -
        (a.radius ? 0 : a.halfExtents[k]) - (b.radius ? 0 : b.halfExtents[k])))
      if (Math.hypot(...gap) <= a.radius + b.radius) expected.add(a.id * 1000 + b.id)
    }
    const found = new Set(world.contacts.map(c => c.a.id * 1000 + c.b.id))
    assert.deepEqual(found, expected)
    assert.ok(world.stats.candidates < 180 * 179 / 10)
  }
})

test('seeded sweeps agree with independent convex minimization and bisection', () => {
  const random = rng(236129)
  const vec = (scale, bias) => Array.from({ length: 4 }, () => random() * scale + bias)
  const world = new World4()
  let hits = 0
  for (let i = 0; i < 600; i++) {
    const h = vec(1.5, 0.1)
    const p = vec(8, -4), v = vec(12, -6)
    const r = 0.1 + random() * 2
    world.clear()
    world.add({ ...box, halfExtents: h })
    const hit = world.sweepSphere(p, r, v)
    const distance = t => Math.hypot(...p.map((x, k) => Math.max(0, Math.abs(x + v[k] * t) - h[k]))) - r
    let lo = 0, hi = 1
    for (let j = 0; j < 70; j++) {
      const left = (2 * lo + hi) / 3, right = (lo + 2 * hi) / 3
      if (distance(left) < distance(right)) hi = right
      else lo = left
    }
    if (distance(hi) > 0) {
      assert.equal(hit, null)
      continue
    }
    assert.ok(hit)
    hits++
    lo = 0
    for (let j = 0; j < 50; j++) {
      const mid = (lo + hi) / 2
      if (distance(mid) > 0) lo = mid
      else hi = mid
    }
    near(hit.fraction, hi)
    near(Math.hypot(...hit.normal), 1)
  }
  assert.ok(hits > 25)
})

test('World4 OBB broadphase, query bounds and orientation remain synchronized', () => {
  const world = new World4()
  const gate = world.add({ shape: 'obb', halfExtents: [2, 0.4, 0.4, 0.1], mass: 0 })
  const probe = world.add({ sensor: true, radius: 0.05, position: alongW(1.9) })
  assert.equal(gate.position, gate.obb.center)
  assert.equal(gate.matrix, gate.obb.matrix)
  assert.equal(gate.halfExtents, gate.obb.halfExtents)
  assert.equal(world.step().length, 0)
  assert.throws(() => probe.setOrientation(mat4()), TypeError)
  assert.throws(() => gate.setOrientation([1, 1, 1, 1]), TypeError)
  gate.setOrientation(rotation4([0, 0, Math.PI / 2]))
  assert.equal(world.step().length, 1)
  assert.deepEqual(world.overlapSphere(alongW(1.9), 0.05), [gate])
  assert.deepEqual(world.overlapBox(alongW(2.1), [0.1, 0.1, 0.1, 0.2]), [gate])
  assert.deepEqual(world.overlapSphere([0.2, 0, 0, 0], 0.09), [])
  const ray = world.raycast(alongW(3), alongW(-1))
  near(ray.distance, 1)
  vectorNear(ray.normal, w)
  const sweep = world.sweepSphere(alongW(3), 0.1, alongW(-6))
  near(sweep.distance, 0.9)
  vectorNear(sweep.point, alongW(2))
  gate.setOrientation(mat4())
  assert.equal(world.step().length, 0)
  near(world.raycast(alongW(3), alongW(-1)).distance, 2.9)
})

test('oriented static wall reflects all three moving shape types in both insertion orders', () => {
  const matrix = rotation4([0.61, 0.16, 0.9, -0.42, 0.23, 0.82])
  const normal = transform4(matrix, w)
  for (const shape of ['sphere', 'box', 'obb']) for (const reverse of [false, true]) {
    const world = new World4()
    const plate = new Body4({
      shape: 'obb', matrix, halfExtents: [2, 2, 2, 0.03], mass: 0, restitution: 1, friction: 0,
    })
    const body = new Body4({
      shape, matrix, radius: 0.2, halfExtents: [0.2, 0.2, 0.2, 0.2],
      position: scale4(normal, 3), velocity: scale4(normal, -12), restitution: 1, friction: 0,
    })
    world.add(reverse ? body : plate)
    world.add(reverse ? plate : body)
    const contacts = world.step(0.5)
    assert.equal(contacts.length, 1)
    assert.ok(contacts[0].continuous)
    const support = shape === 'box' ? 0.2 * normal.reduce((s, n) => s + Math.abs(n), 0) : 0.2
    near(contacts[0].time, (3 - 0.03 - support) / 12)
    vectorNear(contacts[0].normal, scale4(normal, reverse ? -1 : 1))
    vectorNear(body.velocity, scale4(normal, 12))
    vectorNear(body.position, scale4(normal, 3 + 2 * (0.03 + support)))
    vectorNear(plate.position, origin)
    assert.equal(world.stats.ccdOverflows, 0)
  }
})

test('World4 oriented probe sweeps and overlaps filter spheres, boxes and other OBBs', () => {
  const matrix = rotation4([0, 0, Math.PI / 4])
  const n = transform4(matrix, w)
  for (const shape of ['sphere', 'box', 'obb']) {
    const world = new World4()
    const candidate = world.add({
      shape, radius: 0.3, halfExtents: [0.3, 0.3, 0.3, 0.3], matrix, mass: 0, group: 4,
    })
    const probe = new OBB4({ matrix, halfExtents: [2, 2, 2, 0.1], center: scale4(n, 3) })
    const delta = scale4(n, -6)
    const hit = world.sweepOBB(probe, delta, { mask: 4 })
    assert.equal(hit.body, candidate)
    const extent = 0.1 + 0.3 * (shape === 'box' ? Math.SQRT2 : 1)
    near(hit.distance, 3 - extent)
    vectorNear(hit.normal, n)
    vectorNear(hit.center, scale4(n, extent))
    vectorNear(probe.center, scale4(n, 3))
    assert.equal(world.sweepOBB(probe, delta, { mask: 2 }), null)
    assert.deepEqual(world.overlapOBB(probe), [])
    probe.center.set(hit.center)
    assert.deepEqual(world.overlapOBB(probe), [candidate])
    candidate.sensor = true
    assert.deepEqual(world.overlapOBB(probe), [])
    assert.deepEqual(world.overlapOBB(probe, { includeSensors: true }), [candidate])
    candidate.enabled = false
    assert.equal(world.sweepOBB(probe, delta, { includeSensors: true }), null)
  }
})

test('World4 OBB contacts reject a separating mixed plane even when face projections overlap', () => {
  const world = new World4()
  const a = world.add({ shape: 'box', halfExtents: [1.17, 1.17, 0.46, 0.16], mass: 0 })
  const b = world.add({
    shape: 'obb', matrix: rotation4([-1.31, 0.63, 0.67, -0.61, 1.25, -0.16]),
    halfExtents: [0.98, 0.74, 0.71, 0.24], position: [-0.21, 0.25, 0.81, -1.44], sensor: true,
  })
  assert.equal(world.step(0).length, 0)
  assert.equal(world.stats.candidates, 1)
  assert.deepEqual(world.overlapOBB(b.obb), [])
  const displacement = scale4(b.position, -1)
  const predicted = world.sweepOBB(b.obb, displacement)
  assert.equal(predicted.body, a)
  b.velocity.set(displacement)
  const [hit] = world.step(1)
  assert.equal(hit.sensor, true)
  near(hit.time, predicted.fraction)
  vectorNear(hit.normal, predicted.normal)
  vectorNear(b.position, origin)
})

test('kinematic OBB carries a dynamic OBB along a four-component normal', () => {
  const matrix = rotation4([0.3, -0.4, 0.45, 0.8, 0.7, -0.12])
  const n = transform4(matrix, w)
  const world = new World4()
  const kinematic = world.add({
    shape: 'obb', matrix, kinematic: true, restitution: 0, friction: 0, velocity: scale4(n, 10),
  })
  const b = world.add({
    shape: 'obb', matrix, restitution: 0, friction: 0, position: scale4(n, 2),
  })
  world.step(0.3)
  near(world.contacts[0].time, 0.1)
  vectorNear(kinematic.position, scale4(n, 3))
  vectorNear(b.position, scale4(n, 4))
  vectorNear(b.velocity, scale4(n, 10))
  assert.equal(world.stats.ccdOverflows, 0)
})

function volley(count, staggered, maxPendingEvents = 65536) {
  // Even a one-batch budget per body must cover every independent projectile.
  const world = new World4({ maxEvents: 1, maxPendingEvents })
  const plane = { ...box, halfExtents: [count, 1, 1, 0.003], restitution: 1 }
  const wall = world.add({ ...plane, position: alongW(5) })
  const front = world.add({ ...plane, position: alongW(2), sensor: true })
  const hidden = world.add({ ...plane, position: alongW(7), sensor: true })
  const bullets = []
  for (let i = 0; i < count; i++) {
    bullets.push(world.add({
      radius: 0.03, position: [i * 0.2, 0, 0, staggered ? i / count : 0],
      velocity: alongW(1200), restitution: 1,
    }))
  }
  return { world, wall, front, hidden, bullets }
}

test('CCD resolves 512 same-time and 512 asynchronous shots without a shared event cutoff', () => {
  const count = 512
  for (const staggered of [false, true]) {
    const { world, wall, front, hidden, bullets } = volley(count, staggered)
    const hits = world.step()
    assert.equal(world.stats.ccdBatches, staggered ? count : 1)
    assert.equal(world.stats.ccdImpacts, count)
    assert.equal(world.stats.ccdOverflows, 0)
    assert.equal(world.stats.ccdClippedTime, 0)
    assert.ok(world.stats.ccdDiscarded >= count)
    assert.ok(world.stats.candidates <= count * 8)
    assert.equal(hits.length, count * 2)
    assert.equal(hits.filter(c => c.a === front).length, count)
    assert.equal(hits.filter(c => c.a === wall).length, count)
    assert.ok(!hits.some(c => c.a === hidden))
    for (const c of hits) near(c.time, (c.a.position[3] - c.b.previousPosition[3] - 0.033) / 1200)
    for (const b of bullets) {
      near(b.position[3], -0.066 - b.previousPosition[3])
      near(b.velocity[3], -1200)
    }
    // Same IDs and state produce the same chronological result after pool reuse.
    const first = hits.map(c => [c.a.id, c.b.id, c.time])
    for (const b of bullets) {
      b.position.set(b.previousPosition)
      b.velocity[3] = 1200
    }
    world.time = 0
    world._order.reverse()
    assert.deepEqual(world.step().map(c => [c.a.id, c.b.id, c.time]), first)
  }
})

test('CCD simultaneous orthogonal constraints consume one response batch on the same body', () => {
  const world = new World4({ maxEvents: 1 })
  const plate = { ...box, restitution: 1, friction: 0 }
  world.add({ ...plate, position: [2.1, 0, 0, 0], halfExtents: [1, 5, 5, 5] })
  world.add({ ...plate, position: alongW(2.1), halfExtents: [5, 5, 5, 1] })
  const b = world.add({ radius: 0.1, velocity: [10, 0, 0, 10], restitution: 1, friction: 0 })
  world.step(0.2)
  assert.equal(world.stats.ccdBatches, 1)
  assert.equal(world.stats.ccdImpacts, 2)
  assert.equal(world.stats.ccdOverflows, 0)
  vectorNear(b.velocity, [-10, 0, 0, -10])
  vectorNear(b.position, origin)
})

test('CCD refits redirected paths and follows a secondary impulse outside the original swept bounds', () => {
  for (const padding of [0, 48, 125]) {
    const world = new World4()
    const bullet = world.add({ velocity: alongW(10), radius: 0.1, restitution: 1 })
    const target = world.add({ position: alongW(-1), radius: 0.1, restitution: 1 })
    world.add({ ...box, position: alongW(2.1), restitution: 1 })
    const marker = world.add({ sensor: true, mass: 0, radius: 0.1, position: alongW(-1.5) })
    for (let i = 0; i < padding; i++) world.add({ position: [i * 2, 3, 0, 0], mass: 0, enabled: i % 27 !== 0 })
    world.step(0.4)
    assert.equal(world.stats.ccdImpacts, 2)
    assert.equal(world.stats.ccdOverflows, 0)
    const hit = world.contacts.find(c => c.b === marker)
    assert.equal(hit.a, target)
    near(hit.time, 0.31)
    near(bullet.position[3], -0.8)
    near(bullet.velocity[3], 0)
    near(target.position[3], -2.2)
    near(target.velocity[3], -10)
    world.clear()
    assert.equal(world.stats.ccdQueuePeak, 0)
  }
})

test('CCD clips motion at a known-safe time on exhausted response or queue budget', () => {
  const world = new World4({ maxEvents: 1 })
  const b = world.add({ velocity: alongW(10), radius: 0.1, restitution: 1 })
  for (const t of [-2.1, 2.1]) world.add({ ...box, position: alongW(t), restitution: 1 })
  world.step(0.65)
  near(world.time, 0.65)
  near(b.position[3], -1)
  near(world.stats.ccdClippedTime, 0.35)
  assert.equal(world.stats.ccdOverflows, 1)
  assert.equal(world.stats.ccdQueueOverflows, 0)
  world.maxEvents = 8
  world.step(0.35)
  near(b.position[3], -0.5)
  assert.equal(world.stats.ccdOverflows, 0)

  const { world: limited, bullets } = volley(8, true, 4)
  limited.step()
  assert.equal(limited.stats.ccdQueuePeak, 4)
  assert.equal(limited.stats.ccdQueueOverflows, 1)
  assert.equal(limited.stats.ccdOverflows, 1)
  near(limited.stats.ccdClippedTime, limited.fixedDt)
  for (const b of bullets) vectorNear(b.position, b.previousPosition)
  limited.maxPendingEvents = 64
  limited.step()
  assert.equal(limited.stats.ccdOverflows, 0)
  assert.equal(limited.stats.ccdImpacts, 8)
  for (const b of bullets) near(b.velocity[3], -1200)
  assert.throws(() => new World4({ maxPendingEvents: 0 }), RangeError)
})

test('CCD compacts invalidated sensor predictions before enforcing queue capacity', () => {
  const world = new World4({ maxPendingEvents: 3 })
  const b = world.add({ velocity: alongW(10), radius: 0.1, restitution: 1 })
  const wall = world.add({ ...box, position: alongW(1.2), halfExtents: [1, 1, 1, 0.1], restitution: 1 })
  const markers = [2, 3, -1, -2].map(t => world.add({
    sensor: true, mass: 0, radius: 0.1, position: alongW(t), group: 2, mask: 1,
  }))
  world.step(0.6)
  assert.equal(world.stats.ccdQueuePeak, 3)
  assert.equal(world.stats.ccdQueueOverflows, 0)
  assert.equal(world.stats.ccdDiscarded, 2)
  assert.deepEqual(world.contacts.map(c => c.b.id), [wall.id, markers[2].id, markers[3].id])
  near(b.position[3], -4)
})

test('CCD mixed trajectories agree across one indexed step and eight short linear-scan steps', () => {
  const random = rng(75867)
  const vector = (count, scale) => Array.from({ length: count }, () => (2 * random() - 1) * scale)
  let hits = 0
  for (let trial = 0; trial < 16; trial++) {
    const indexed = new World4({ maxEvents: 96 }), linear = new World4({ maxEvents: 96 })
    const add = options => { indexed.add(options); linear.add(options) }
    for (let i = 0; i < 12; i++) {
      add({
        shape: ['sphere', 'box', 'obb'][i % 3], radius: 0.15, halfExtents: [0.07, 0.1, 0.09, 0.1],
        matrix: rotation4(vector(6, 2)), position: Array.from({ length: 4 }, (_, k) => i & (1 << k) ? 0.48 : -0.48),
        velocity: vector(4, 12), mass: 0.25 + random() * 1.25, restitution: 0.93, friction: 0, ccd: true,
      })
    }
    for (let k = 0; k < 4; k++) for (const side of [-1, 1]) {
      const p = origin.slice(), h = [3, 3, 3, 3]
      p[k] = 1.4 * side
      h[k] = 0.05
      add({ ...box, position: p, halfExtents: h, restitution: 0.93, friction: 0 })
    }
    for (let i = 0; i < 40; i++) indexed.add({ position: [10 + i, 0, 0, 0], mass: 0 })
    indexed.step(0.25)
    hits += indexed.stats.ccdImpacts
    assert.equal(indexed.stats.ccdOverflows, 0)
    for (let i = 0; i < 8; i++) linear.step(0.25 / 8)
    for (let i = 0; i < 12; i++) {
      vectorNear(indexed.bodies[i].position, linear.bodies[i].position)
      vectorNear(indexed.bodies[i].velocity, linear.bodies[i].velocity)
    }
  }
  assert.ok(hits > 200)
})
