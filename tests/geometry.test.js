import test from 'node:test'
import assert from 'node:assert/strict'
import {
  box4, tesseract, cell24, cell120, cell600, simplex4, crossPolytope4,
  createSlicer4, slice4, slicePlane4, polytope4, extrude4, duoprism4, createConvexQuery4,
} from '../engine/geometry.js'
import { rotation4, transformPoints4, transpose4, transform4, length4, sub4 } from '../engine/math.js'

const types = [
  // factory, vertices, edges, faces, cells, vertices per face, vertices per cell
  [simplex4, 5, 10, 10, 5, 3, 4],
  [tesseract, 16, 32, 24, 8, 4, 8],
  [crossPolytope4, 8, 24, 32, 16, 3, 4],
  [cell24, 24, 96, 96, 24, 3, 6],
  [cell120, 600, 1200, 720, 120, 5, 20],
  [cell600, 120, 720, 1200, 600, 3, 4],
]

function edgeKey(a, b) {
  return Math.min(a, b) + '/' + Math.max(a, b)
}

function near(value, expected, epsilon = 1e-10) {
  assert.ok(Math.abs(value - expected) < epsilon, 'expected ' + expected + ', got ' + value)
}

for (const [build, nv, ne, nf, nc, faceSize, cellSize] of types) {
  test(build.name + ' has regular edge lengths, complete cell incidence and closed boundaries', () => {
    const { vertices, edges, faces, cells, cellFaces, cellEdges } = build(3)
    assert.deepEqual([vertices.length / 4, edges.length / 2, faces.length, cells.length], [nv, ne, nf, nc])
    assert.equal(nv - ne + nf - nc, 0)
    const point = i => vertices.subarray(4 * i, 4 * i + 4)
    const radius = build === tesseract ? 6 : 3
    for (let i = 0; i < nv; i++) near(length4(point(i)), radius)
    const edgeLength = length4(sub4(point(edges[0]), point(edges[1])))
    const known = new Set()
    for (let i = 0; i < ne; i++) {
      const a = edges[2 * i], b = edges[2 * i + 1]
      assert.ok(a < b && b < nv)
      near(length4(sub4(point(a), point(b))), edgeLength)
      known.add(edgeKey(a, b))
    }
    assert.equal(known.size, ne)
    for (const face of faces) {
      assert.equal(face.length, faceSize)
      for (let i = 0; i < face.length; i++) {
        assert.ok(known.has(edgeKey(face[i], face[(i + 1) % face.length])))
      }
    }
    const faceUses = new Uint8Array(nf)
    for (let i = 0; i < nc; i++) {
      const cell = new Set(cells[i])
      assert.equal(cell.size, cellSize)
      assert.equal(cellSize - cellEdges[i].length + cellFaces[i].length, 2)
      for (const e of cellEdges[i]) assert.ok(cell.has(edges[2 * e]) && cell.has(edges[2 * e + 1]))
      for (const f of cellFaces[i]) {
        faceUses[f]++
        assert.ok(faces[f].every(id => cell.has(id)))
      }
    }
    assert.ok(faceUses.every(n => n === 2))
  })
}

function sectionCounts({ dimension, vertices, edges, faces, triangles }) {
  return [dimension, vertices.length / 3, edges.length / 2, faces.length, triangles.length / 3]
}

function closedSection(section) {
  const { vertices: p, edges, faces, triangles } = section
  const nv = p.length / 3
  assert.equal(section.dimension, 3)
  assert.equal(nv - edges.length / 2 + faces.length, 2)
  assert.equal(triangles.length / 3, 2 * nv - 4)
  assert.ok(p.every(Number.isFinite))
  const origin = [0, 0, 0]
  for (let i = 0; i < p.length; i++) origin[i % 3] += p[i] / nv
  const uses = new Map()
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1]
    assert.ok(a !== b && a < nv && b < nv)
    uses.set(edgeKey(a, b), 0)
  }
  assert.equal(uses.size, edges.length / 2)
  for (const face of faces) {
    assert.equal(new Set(face).size, face.length)
    for (let i = 0; i < face.length; i++) {
      const key = edgeKey(face[i], face[(i + 1) % face.length])
      assert.ok(uses.has(key))
      uses.set(key, uses.get(key) + 1)
    }
  }
  for (const count of uses.values()) assert.equal(count, 2)
  let volume = 0
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const det = nx * (p[a] - origin[0]) + ny * (p[a + 1] - origin[1]) + nz * (p[a + 2] - origin[2])
    assert.ok(det > 0, 'triangles must have non-zero area and outward winding')
    volume += det / 6
  }
  return volume
}

test('central, outer and coplanar W cuts through a tesseract are closed cubes', () => {
  const cube = tesseract()
  for (const w of [-1, -0.5, 0, 0.9, 1]) {
    const slice = slice4(cube, w)
    assert.deepEqual(sectionCounts(slice), [3, 8, 12, 6, 12])
    near(closedSection(slice), 8)
  }
  assert.deepEqual(sectionCounts(slice4(cube, 1.0001)), [-1, 0, 0, 0, 0])
  near(closedSection(slice4(box4([1, 2, 3, 100]), 35)), 48)
})

test('supporting planes produce one point, one segment, one polygon or one whole cell', () => {
  const cube = tesseract()
  const normals = [[1, 1, 1, 1], [1, 1, 1, 0], [1, 1, 0, 0], [1, 0, 0, 0]]
  const expected = [[0, 1, 0, 0, 0], [1, 2, 1, 0, 0], [2, 4, 4, 1, 2], [3, 8, 12, 6, 12]]
  for (const sign of [-1, 1]) {
    for (let d = 0; d <= 3; d++) {
      const result = slicePlane4(cube, normals[d], sign * Math.sqrt(4 - d))
      assert.deepEqual(sectionCounts(result), expected[d])
      if (d === 3) near(closedSection(result), 8)
    }
  }
  assert.deepEqual(sectionCounts(slice4(simplex4(), 1)), [0, 1, 0, 0, 0])
  assert.deepEqual(sectionCounts(slice4(simplex4(), -0.25)), [3, 4, 6, 4, 4])
})

test('diagonal sections deduplicate coplanar faces, round-trip to original 4D world', () => {
  const cube = tesseract()
  const oct = slicePlane4(cube, [1, 1, 1, 1])
  assert.deepEqual(sectionCounts(oct), [3, 6, 12, 8, 8])
  near(closedSection(oct), 32 / 3)
  const prism = slicePlane4(cube, [1, 1, 0, 0])
  assert.deepEqual(sectionCounts(prism), [3, 8, 12, 6, 12])
  near(closedSection(prism), 8 * Math.SQRT2)
  const oblique = slicePlane4(cube, [2, -3, 5, 7], 0.3)
  const inverse = transpose4(oblique.frame)
  for (let i = 0; i < oblique.vertices.length; i += 3) {
    const world = transform4(inverse, [...oblique.vertices.slice(i, i + 3), oblique.offset])
    assert.equal(world.filter(value => Math.abs(Math.abs(value) - 1) < 1e-10).length, 3)
    near((world[0] * 2 - world[1] * 3 + world[2] * 5 + world[3] * 7) / Math.sqrt(87), 0.3)
  }
})

test('seeded rotations and vertex-level cuts retain closed two-manifold sections of all six solids', () => {
  let seed = 137
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (const [build] of types) {
    const mesh = build()
    const slicer = createSlicer4(mesh)
    const positions = new Float64Array(mesh.vertices.length)
    for (let i = 0; i < 12; i++) {
      const matrix = rotation4(Array.from({ length: 6 }, () => random() * 2 * Math.PI))
      transformPoints4(mesh.vertices, matrix, null, positions)
      closedSection(slicer.slice(0, positions))
      const critical = slicer.slice(positions[3], positions)
      if (critical.dimension === 3) closedSection(critical)
      else assert.equal(critical.dimension, 0)
    }
    for (const normal of [[1, 1, 0, 0], [1, 1, 1, 1], [1, 1, 1, 0], [0, 0, 0, 1]]) {
      closedSection(slicePlane4(mesh, normal))
    }
  }
})

test('section tolerances scale with the geometry and respect translation', () => {
  for (const scale of [1e-50, 1, 1e50]) {
    const shape = tesseract(scale)
    const section = slicePlane4(shape, [1, 1, 1, 1])
    near(closedSection(section) / scale ** 3, 32 / 3)
    assert.equal(slice4(shape, scale * 1.001).dimension, -1)
  }
  const cube = tesseract()
  const farAway = transformPoints4(cube.vertices, rotation4([]), [1e10, -1e9, 1e11, 1e10])
  near(closedSection(slice4(cube, 1e10, farAway)), 8, 1e-4)
  const rounded = new Float32Array(tesseract(.7).vertices)
  near(closedSection(slice4(cube, .7, rounded)), 1.4 ** 3, 1e-6)
  const collapsed = cube.vertices.map((x, i) => i % 4 === 3 ? 0 : x)
  assert.throws(() => slice4(cube, 0, collapsed), RangeError)
  assert.equal(slice4(cube, 1, collapsed).dimension, -1)
})

test('independent snapshots and reusable section buffers have explicit lifetimes', () => {
  const cube = tesseract()
  const copy = polytope4(cube.vertices, cube.cells)
  const result = slice4(cube)
  const snapshot = structuredClone(result)
  assert.equal(slice4(cube, -5).dimension, -1)
  assert.deepEqual(result, snapshot)
  const slicer = createSlicer4(cube)
  const borrowed = slicer.slice()
  assert.equal(borrowed, slicer.slice(0.1))
  assert.equal(borrowed, slicer.slice(2))
  assert.equal(borrowed.dimension, -1)
  cube.vertices.fill(0)
  cube.cells[0].fill(0)
  near(closedSection(slice4(copy)), 8)
})

test('invalid sizes, topology, normals and cuts reject bad data', () => {
  assert.throws(() => tesseract(-1), RangeError)
  assert.throws(() => cell24(Infinity), RangeError)
  assert.throws(() => box4([1, 1, 1]), RangeError)
  assert.throws(() => polytope4([0, 1], []), RangeError)
  const cube = tesseract()
  assert.throws(() => slice4(cube, NaN), RangeError)
  assert.throws(() => slice4(cube, 0, [0, 0, 0, 0]), RangeError)
  assert.throws(() => slicePlane4(cube, [0, 0, 0, 0]), RangeError)
  cube.cells[0][0] = 100
  assert.throws(() => polytope4(cube.vertices, cube.cells), RangeError)
  cube.vertices[0] = Infinity
  assert.throws(() => slice4(cube), RangeError)
})

test('duoprisms use the product topology and slice into ordinary prisms', () => {
  for (const [p, q] of [[3, 3], [4, 4], [7, 5], [12, 8]]) {
    const shape = duoprism4(p, q)
    assert.equal(shape.vertices.length, p * q * 4)
    assert.equal(shape.edges.length, 4 * p * q)
    assert.equal(shape.faces.length, p * q + p + q)
    assert.equal(shape.cells.length, p + q)
    const section = slice4(shape)
    assert.deepEqual(sectionCounts(section), [3, 2 * p, 3 * p, p + 2, 4 * p - 4])
    closedSection(section)
    const hull = createConvexQuery4(shape)
    assert.ok(hull.contains([0, 0, 0, 0]))
    assert.ok(!hull.contains([1.01, 0, 0, 0]))
  }
  assert.throws(() => duoprism4(2, 7), RangeError)
  assert.throws(() => duoprism4(3, 4.1), RangeError)
})

test('extruding a convex 3D mesh preserves all inner and supporting W sections', () => {
  const base = slice4(tesseract())
  const prism = extrude4(base.vertices, base.faces, 0.4)
  for (const w of [-0.4, 0, 0.2, 0.4]) near(closedSection(slice4(prism, w)), 8)
  assert.equal(slice4(prism, 0.401).dimension, -1)
  assert.throws(() => extrude4(base.vertices, [[], [], [], []]), RangeError)
  assert.throws(() => extrude4(base.vertices.subarray(1), base.faces), RangeError)
})

test('4D convex ray queries clip parallel, inward, inside, tangent, and bounded rays', () => {
  const shape = box4([1, 2, 3, 4])
  const query = createConvexQuery4(shape)
  assert.ok(query.contains([1, -2, 3, -4]))
  assert.ok(!query.contains([0, 0, 0, 4.001]))
  const hit = query.raycast([0, 1, 0, 9], [0, 0, 0, -4], 5)
  assert.equal(hit.inside, false)
  near(hit.distance, 5)
  near(length4(sub4(hit.point, [0, 1, 0, 4])), 0)
  near(length4(sub4(hit.normal, [0, 0, 0, 1])), 0)
  const inside = query.raycast([0, 1, 0, 2], [0, -2, 0, 0])
  assert.equal(inside.inside, true)
  near(inside.distance, 3)
  near(length4(sub4(inside.normal, [0, -1, 0, 0])), 0)
  assert.equal(query.raycast([0, 1, 0, 9], [0, 0, 0, -1], 4.999), null)
  assert.equal(query.raycast([0, 1, 0, 9], [0, 0, 0, 1]), null)
  assert.equal(query.raycast([0, 1, 0, 9], [1, 0, 0, 0]), null)
  assert.equal(query.raycast([0, 1, 0, 2], [0, 1, 0, 0], 0.9), null)
  near(query.raycast([0, 0, 0, 4], [1, 0, 0, 0]).distance, 0)
  near(query.raycast([0, 3, 0, 4], [0, -1, 0, 0]).distance, 1)
  assert.throws(() => query.raycast([0, 0, 0, 0], [0, 0, 0, 0]), RangeError)
  assert.throws(() => query.contains([1, 2, 3]), RangeError)
  shape.vertices.fill(0)
  assert.ok(query.contains([0, 0, 0, 3]))
  assert.throws(() => createConvexQuery4(shape), RangeError)
})

test('world-space raycasts agree with rotated scaled models, including float32 storage', () => {
  const center = [3, 5, 7, -9]
  const matrix = rotation4([3, 2, 1, -0.8, 0.5, 0.7])
  for (const [factory] of types) {
    const shape = factory(2)
    const point = shape.vertices.subarray(0, 4)
    const distance = length4(point)
    for (const Buffer of [Float32Array, Float64Array]) {
      const positions = transformPoints4(shape.vertices, matrix, center, new Buffer(shape.vertices.length))
      const hull = createConvexQuery4(shape, positions)
      const hit = hull.raycast(center, transform4(matrix, point))
      near(hit.distance, distance, 2e-5)
      assert.ok(hull.contains(hit.point))
      assert.ok(hull.contains(positions.subarray(0, 4)))
      near(length4(hit.normal), 1)
      assert.ok(shape.cells[hit.cell].includes(0))
    }
  }
})
