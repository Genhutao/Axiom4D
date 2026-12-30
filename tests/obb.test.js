import test from 'node:test'
import assert from 'node:assert/strict'
import { OBB4 } from '../engine/obb.js'
import { Random } from '../engine/runtime.js'
import { add4, cross4, dot4, length4, mat4, normalize4, rotation4, scale4, transform4 } from '../engine/math.js'

const zero = [0, 0, 0, 0]
const ones = [1, 1, 1, 1]
const w = t => [0, 0, 0, t]
function near(value, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' != ' + expected)
}
function near4(a, b, tolerance) {
  for (let i = 0; i < 4; i++) near(a[i], b[i], tolerance)
}
function point(box, local) { return add4(box.center, transform4(box.matrix, local)) }
function vertices(box) {
  return Array.from({ length: 16 }, (_, mask) =>
    point(box, box.halfExtents.map((size, k) => mask & (1 << k) ? size : -size)))
}

// Independent reference. Explicitly project all 32 vertices on every
// generalized cross product, then intersect the resulting time intervals.
function reference(a, b, delta = zero) {
  const av = vertices(a), bv = vertices(b)
  const axes = [a, b].flatMap(box => [0, 4, 8, 12].map(i => box.matrix.slice(i, i + 4)))
  let depth = Infinity, from = 0, to = 1
  const separators = []
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 7; j++) for (let k = j + 1; k < 8; k++) {
    const n = cross4(axes[i], axes[j], axes[k])
    if (length4(n) < 1e-11) continue
    normalize4(n, n)
    const ad = av.map(p => dot4(p, n)), bd = bv.map(p => dot4(p, n))
    const right = Math.max(...ad) - Math.min(...bd)
    const left = Math.min(...ad) - Math.max(...bd)
    depth = Math.min(depth, right, -left)
    if (left > 1e-10 || right < -1e-10) separators.push([i, j, k])
    const speed = dot4(delta, n)
    if (Math.abs(speed) < 1e-12) {
      if (left > 1e-10 || right < -1e-10) to = -1
    } else {
      from = Math.max(from, Math.min(left / speed, right / speed))
      to = Math.min(to, Math.max(left / speed, right / speed))
    }
  }
  return { separators, depth, fraction: from <= to ? from : null }
}

test('OBB4 validates sizes and axes, accepts Float32 drift and orthogonal reflections', () => {
  const a = new OBB4()
  const previous = a.matrix.slice()
  assert.throws(() => a.setHalfExtents([0, 1, 1, 1]), RangeError)
  assert.throws(() => new OBB4({ center: [0, NaN, 0, 0] }), RangeError)
  assert.throws(() => a.setOrientation([1, 2]), TypeError)
  const shear = mat4()
  shear[3] = 0.1
  assert.throws(() => a.setOrientation(shear), RangeError)
  assert.throws(() => a.setOrientation(new Float64Array(16)), RangeError)
  assert.deepEqual(a.matrix, previous)
  const reflected = mat4()
  reflected[15] = -1
  a.setOrientation(reflected)
  near4(a.support(w(1)), [0.5, 0.5, 0.5, 0.5])
  const m = rotation4([0.1, 0.2, -0.3, 0.4, 1.2, -0.6], new Float32Array(16))
  a.setOrientation(m)
  for (const i of [0, 4, 8, 12]) for (const j of [0, 4, 8, 12]) {
    near(dot4(a.matrix.subarray(i), a.matrix.subarray(j)), Number(i === j), 1e-14)
  }
})

test('OBB4 support, world bounds and closest points agree with all 16 corners', () => {
  const a = new OBB4({
    center: [0.2, -0.3, 0.7, 0.8], halfExtents: [1.5, 2, 3, 0.1],
    matrix: rotation4([0.62, 1.17, 0.91, 2, -1.2, 0.11]),
  })
  const corners = vertices(a)
  for (const v of corners) assert.ok(a.contains(v))
  const d = [1.4, -0.1, 0.7, -0.2]
  near(dot4(a.support(d), d), Math.max(...corners.map(v => dot4(v, d))))
  const bound = a.bounds()
  for (let k = 0; k < 4; k++) near(bound[k], Math.max(...corners.map(v => v[k])) - a.center[k])
  const external = point(a, [-2, 1, 4, 1])
  assert.equal(a.contains(external), false)
  assert.equal(a.closestPoint(external, external), external)
  near4(external, point(a, [-1.5, 1, 3, 0.1]))
  near4(a.closestPoint(a.center), a.center)
})

test('a single mixed A0 / A1 / B2 triple can be the only separating axis', () => {
  const a = new OBB4({ halfExtents: [1.17, 1.17, 0.46, 0.16] })
  const b = new OBB4({
    halfExtents: [0.98, 0.74, 0.71, 0.24], center: [-0.21, 0.25, 0.81, -1.44],
    matrix: rotation4([-1.31, 0.63, 0.67, -0.61, 1.25, -0.16]),
  })
  const ref = reference(a, b)
  assert.deepEqual(ref.separators, [[0, 1, 6]])
  near(ref.depth, -0.09127444307439081)
  assert.equal(a.intersects(b), false)
  assert.equal(b.intersects(a), false)
  assert.equal(a.intersect(b), null)
  const sweep = a.sweepBox(b, scale4(b.center, -1))
  near(sweep.fraction, reference(a, b, scale4(b.center, -1)).fraction)
  b.center.set(sweep.center)
  near(a.intersect(b).depth, 0)
  near4(a.intersect(b).normal, sweep.normal)
})

test('box contact depth handles containment, tangency and cache invalidation', () => {
  const a = new OBB4({ halfExtents: ones })
  const b = new OBB4({ halfExtents: [0.3, 0.4, 0.4, 0.2], center: w(0.4) })
  near(a.intersect(b).depth, 0.8)
  near4(a.intersect(b).normal, w(1))
  near4(b.intersect(a).normal, w(-1))
  b.center.set(w(1.2))
  near(a.intersect(b).depth, 0)
  b.setHalfExtents([0.4, 0.4, 0.4, 0.1])
  assert.equal(a.intersects(b), false)
  b.setOrientation(rotation4([0, 0, Math.PI / 2]))
  near(a.intersect(b).depth, 0.2)
  a.setHalfExtents([2, 2, 2, 0.9])
  near(a.intersect(b).depth, 0.1)
  a.setOrientation(rotation4([0, 0, 1e-15]))
  near(a.intersect(b).depth, 0.1)
})

test('stationary, moving-away, endpoint and crossing box sweeps', () => {
  const a = new OBB4({ halfExtents: ones })
  const b = new OBB4({ center: w(3) })
  assert.equal(a.sweepBox(b, zero), null)
  assert.equal(a.sweepBox(b, w(2)), null)
  assert.equal(a.sweepBox(b, [1, 0, 0, 0]), null)
  near(a.sweepBox(b, w(-1.5)).fraction, 1)
  const hit = a.sweepBox(b, w(-30))
  near(hit.distance, 1.5)
  near(hit.fraction, 0.05)
  near4(hit.center, w(1.5))
  near4(hit.normal, w(1))
  b.center.set(w(-1.2))
  near(a.sweepBox(b, zero).depth, 0.3)
  near(a.sweepBox(b, w(-30)).fraction, 0)
  b.center.set([5, 0, 0, -2])
  // The swept AABBs overlap, but their time windows on X and W do not.
  assert.equal(a.sweepBox(b, [-5, 0, 0, 10]), null)
})

test('rotated sphere queries and rays have world-space points and normals', () => {
  const a = new OBB4({
    center: [0.4, 0.1, -0.3, 0.5], halfExtents: ones,
    matrix: rotation4([-0.4, 0.17, 0.51, 0.7, -0.45, 1.13]),
  })
  const direction = transform4(a.matrix, w(6))
  const ray = a.raycast(point(a, w(-4)), direction, 6)
  assert.equal(ray.body, a)
  near(ray.distance, 3)
  near(ray.fraction, 0.5)
  near4(ray.normal, transform4(a.matrix, w(-1)))
  near4(ray.point, point(a, w(-1)))
  assert.equal(a.raycast(point(a, w(-4)), direction, 2.9), null)
  near(a.raycast(a.center, direction).distance, 0)
  const sphere = a.intersectSphere(point(a, [1.25, 1.25, 1.25, 1.25]), 0.6)
  near(sphere.depth, 0.1)
  near4(sphere.normal, transform4(a.matrix, [0.5, 0.5, 0.5, 0.5]))
  assert.equal(a.intersectSphere(point(a, [1.25, 1.25, 1.25, 1.25]), 0.49), null)
  near(a.intersectSphere(point(a, w(0.25)), 0.1).depth, 0.85)
  const hit = a.sweepSphere(point(a, [1.5, 1.5, 1.5, -4]), 1, direction)
  near(hit.distance, 2.5)
  near4(hit.normal, transform4(a.matrix, [0.5, 0.5, 0.5, -0.5]))
  near4(hit.point, point(a, [1, 1, 1, -1]))
  assert.equal(a.sweepSphere(point(a, [1.75, 1.75, 0, -4]), 1, direction), null)
})

test('rays, balls and aligned boxes grazing a rotated face survive roundoff', () => {
  const rng = new Random(405)
  const values = (n, scale) => Array.from({ length: n }, () => rng.range(-scale, scale))
  for (let i = 0; i < 256; i++) {
    const a = new OBB4({ center: values(4, 3), halfExtents: ones, matrix: rotation4(values(6, 2)) })
    const v = transform4(a.matrix, w(6))
    near(a.raycast(point(a, [1, 0, 0, -4]), v).distance, 3)
    near(a.sweepSphere(point(a, [1.5, 0, 0, -4]), 0.5, v).distance, 3)
    const b = new OBB4({ center: point(a, [1.5, 0, 0, -4]), matrix: a.matrix })
    near(a.sweepBox(b, v).distance, 2.5)
    assert.equal(a.raycast(point(a, [1 + 1e-8, 0, 0, -4]), v), null)
    assert.equal(a.sweepSphere(point(a, [1.5 + 1e-8, 0, 0, -4]), 0.5, v), null)
    b.center.set(point(a, [1.5 + 1e-8, 0, 0, -4]))
    assert.equal(a.sweepBox(b, v), null)
  }
})

test('seeded 4D SAT, penetration and time of impact match all 56 explicit vertex projections', () => {
  const rng = new Random(962703)
  const values = (count, min, max) => Array.from({ length: count }, () => rng.range(min, max))
  function randomBox(range) {
    return new OBB4({
      center: values(4, -range, range), halfExtents: values(4, 0.1, 1.2),
      matrix: rotation4(values(6, -Math.PI, Math.PI)),
    })
  }
  let overlaps = 0, crossings = 0, misses = 0
  for (let i = 0; i < 300; i++) {
    const a = randomBox(1), b = randomBox(2.2)
    const delta = i % 2 ? values(4, -4, 4) : a.center.map((v, k) => v - b.center[k])
    const ref = reference(a, b, delta)
    const hit = a.intersect(b), swept = a.sweepBox(b, delta)
    assert.equal(a.intersects(b), ref.depth >= 0)
    assert.equal(!!hit, ref.depth >= 0)
    assert.equal(!!swept, ref.fraction !== null)
    if (swept) {
      near(swept.fraction, ref.fraction)
      near(length4(swept.normal), 1)
    }
    if (hit) {
      overlaps++
      near(hit.depth, ref.depth)
      near(length4(hit.normal), 1)
      near4(b.intersect(a).normal, scale4(hit.normal, -1))
      add4(b.center, scale4(hit.normal, hit.depth + 1e-7), b.center)
      assert.equal(a.intersects(b), false)
    } else if (swept) {
      crossings++
      b.center.set(swept.center)
      near(a.intersect(b).depth, 0)
      near4(a.intersect(b).normal, swept.normal)
    } else misses++
  }
  assert.ok(overlaps > 25 && crossings > 25 && misses > 25)
})
