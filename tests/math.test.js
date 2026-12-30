import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PLANES4, vec4, mat4, add4, sub4, scale4, dot4, length4, normalize4, cross4,
  rotation4, rotatePlane4, multiply4, transpose4, transform4, transformPoints4,
  planeFrame4, project4, projectSegment4,
} from '../engine/math.js'

function close(actual, expected, tolerance = 1e-12) {
  assert.equal(actual.length, expected.length)
  for (let i = 0; i < actual.length; i++) {
    assert.ok(Math.abs(actual[i] - expected[i]) <= tolerance, 'index ' + i + ': ' + actual + ' != ' + expected)
  }
}

const basis = Array.from({ length: 4 }, (_, i) => mat4().slice(4 * i, 4 * i + 4))

function checkRotation(matrix) {
  close(multiply4(transpose4(matrix), matrix), mat4())
  const [x, y, z, w] = basis.map(axis => transform4(matrix, axis))
  close(cross4(x, y, z), w)
}

test('vector math handles true W coordinates, large and tiny vectors, and aliased outputs', () => {
  const p = vec4(2, 3, 4, 5), q = vec4(1, -1, 2, 5)
  assert.equal(dot4(p, q), 32)
  assert.equal(length4(vec4(2, -2, 2, -2)), 4)
  assert.equal(add4(p, q, p), p)
  close(p, [3, 2, 6, 10])
  close(sub4(p, q, q), [2, 3, 4, 5])
  close(scale4(q, -2, q), [-4, -6, -8, -10])
  close(normalize4(vec4()), [0, 0, 0, 0])
  for (const value of [1e-250, 1e250]) {
    close(normalize4([value, value, value, -value]), [0.5, 0.5, 0.5, -0.5])
  }
  const a = vec4(3, -2, 1, 1), b = vec4(0, 0, 1, 2), c = vec4(8, 3, 2, -3)
  const perpendicular = cross4(a, b, c)
  assert.ok(length4(perpendicular) > 0)
  for (const v of [a, b, c]) assert.equal(dot4(v, perpendicular), 0)
  close(cross4(a, a, c), vec4())
  close(cross4(a, b, c, c), perpendicular)
})

test('all six positive quarter-turns preserve the complementary plane', () => {
  assert.deepEqual(PLANES4, ['XY', 'XZ', 'XW', 'YZ', 'YW', 'ZW'])
  const adjacent = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]
  for (const [k, [i, j]] of adjacent.entries()) {
    const angles = new Float64Array(6)
    angles[k] = Math.PI / 2
    const r = rotation4(angles)
    checkRotation(r)
    close(transform4(r, basis[i]), basis[j])
    close(transform4(r, basis[j]), scale4(basis[i], -1))
    for (let h = 0; h < 4; h++) {
      if (h !== i && h !== j) close(transform4(r, basis[h]), basis[h])
    }
    close(rotatePlane4(r, j, i, angles[k], r), mat4())
  }
})

test('Euler-plane composition is ordered, orthogonal and supports double rotation', () => {
  const t = Math.PI / 2
  close(transform4(rotation4([t, 0, 0, t]), basis[0]), basis[2])
  const double = rotation4([t, 0, 0, 0, 0, -t])
  close(transform4(double, [2, 3, 5, 7]), [-3, 2, 7, -5])
  for (let i = -10; i <= 10; i++) {
    checkRotation(rotation4([i, i * 2.27, -i / 7, 0.22, i * Math.PI, 2.74 - i]))
  }
  assert.throws(() => rotatePlane4(mat4(), 2, 2, 0), RangeError)
  assert.throws(() => rotatePlane4(mat4(), 2, 4, t), RangeError)
  assert.throws(() => rotation4([NaN]), RangeError)
})

test('matrix products, transpose and batch transforms support in-place and float32 buffers', () => {
  const a = rotation4([1, 2, 3, 4, 5, 6])
  const b = rotation4([-6, 5, -4, 3, -2, 1])
  const ab = multiply4(a, b)
  const left = a.slice(), right = b.slice()
  close(multiply4(left, b, left), ab)
  close(multiply4(a, right, right), ab)
  close(transpose4(right, right), transpose4(ab))
  close(multiply4(left, left, left), multiply4(ab, ab))
  const data = new Float64Array([0, 1, -5, 2, -4, 0.25, 0, 0])
  const p = data.slice(0, 4), q = data.slice(4)
  const offset = vec4(3, 4, 5, 6)
  const expected = [p, q].flatMap(v => Array.from(add4(transform4(a, transform4(b, v)), offset)))
  close(transformPoints4(data, ab, offset, new Float32Array(8)), expected, 1e-6)
  close(transformPoints4(data, ab, offset, data), expected)
  close(transform4(ab, q, q), sub4(expected.slice(4), offset))
  assert.throws(() => transformPoints4([1, 2], ab), RangeError)
  assert.throws(() => transformPoints4(data, ab, null, vec4()), RangeError)
})

test('plane frames rotate arbitrary normals to W, including the negative pole', () => {
  close(planeFrame4([0, 0, 0, 1]), mat4())
  close(planeFrame4([1, 2, 3, 1e-14]), planeFrame4([1, 2, 3, -1e-14]))
  for (const normal of [...basis, [0, 0, 0, -1], [1e-14, 0, 0, -1],
    [-1, -3, 7, -11], [2, -5, -4, 6], [1e-180, 0, 2e-180, 3e-180]]) {
    const frame = planeFrame4(normal)
    checkRotation(frame)
    close(transform4(frame, normalize4(normal)), basis[3])
  }
  assert.throws(() => planeFrame4(vec4()), RangeError)
  assert.throws(() => planeFrame4([Infinity, 1, 2, 3]), RangeError)
})

test('projection clips against the positive eye depth before division', () => {
  const out = new Float64Array([7, 7, 7])
  assert.equal(project4([1, 2, 3, 4], 4, out), null)
  close(out, [7, 7, 7])
  close(project4([1, 2, 3, 2], 4, out), [2, 4, 6])
  close(project4([4, 6, 8, -4], 4), [2, 3, 4])
  const a = [0, 1, 2, 0], b = [4, 5, 6, 4]
  close(projectSegment4(a, b, 4, undefined, 1), [0, 1, 2, 12, 16, 20])
  close(projectSegment4(b, a, 4, undefined, 1), [12, 16, 20, 0, 1, 2])
  assert.equal(projectSegment4(b, b, 4), null)
  assert.throws(() => project4(a, 0), RangeError)
  assert.throws(() => projectSegment4(a, b, 4, undefined, -1), RangeError)
})
