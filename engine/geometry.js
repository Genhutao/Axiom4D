import {
  cross4, dot4, length4, normalize4, planeFrame4, scale4, sub4, transformPoints4, vec4,
} from './math.js'

function positive(value) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Expected a finite positive size')
  return value
}

// Sort a convex face once in a local basis of its 2-plane. Using just the
// first three world coordinates would flatten faces parallel to the W axis.
function orderFace4(face, points) {
  if (face.length === 3) return face
  const center = [0, 0, 0, 0]
  for (const id of face) {
    for (let i = 0; i < 4; i++) center[i] += points[id * 4 + i] / face.length
  }
  const rays = face.map(id => center.map((c, i) => points[id * 4 + i] - c))
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const unit = v => {
    const size = positive(Math.hypot(...v))
    return v.map(value => value / size)
  }
  const u = unit(rays[0])
  let v, best = 0
  for (const ray of rays) {
    const along = dot(u, ray)
    const residual = ray.map((value, i) => value - along * u[i])
    const size = Math.hypot(...residual)
    if (size > best) {
      best = size
      v = residual
    }
  }
  if (!v) throw new RangeError('Degenerate polytope face')
  v = unit(v)
  const angles = rays.map(ray => Math.atan2(dot(v, ray), dot(u, ray)))
  return face.map((_, i) => i).sort((a, b) => angles[a] - angles[b]).map(i => face[i])
}

// A convex 4-polytope is supplied by its vertices and the vertex sets of its
// boundary cells. Two distinct cells sharing >=3 vertices meet in a 2-face.
export function polytope4(vertices, cells) {
  if (vertices.length < 20 || vertices.length % 4 || cells.length < 5) {
    throw new RangeError('Invalid 4-polytope dimensions')
  }
  const points = new Float64Array(vertices)
  const count = points.length / 4
  if (!points.every(Number.isFinite)) throw new RangeError('Vertices must be finite')
  const incident = Array.from({ length: count }, () => [])
  const boundary = Array.from(cells, (cell, id) => {
    const list = Array.from(cell)
    if (list.length < 4 || new Set(list).size !== list.length) {
      throw new RangeError('Cells require at least four unique vertices')
    }
    for (const v of list) {
      if (!Number.isInteger(v) || v < 0 || v >= count) throw new RangeError('Invalid vertex index')
      incident[v].push(id)
    }
    return list
  })
  if (incident.some(list => list.length < 4)) throw new RangeError('Incomplete vertex neighborhood')
  const faces = [], edges = [], edgeIds = new Map()
  const cellFaces = boundary.map(() => [])
  const cellEdges = boundary.map(() => new Set())
  for (let a = 0; a < boundary.length; a++) {
    const common = new Map()
    for (const v of boundary[a]) {
      for (const b of incident[v]) {
        if (b <= a) continue
        let shared = common.get(b)
        if (!shared) common.set(b, shared = [])
        shared.push(v)
      }
    }
    for (const [b, shared] of common) {
      if (shared.length < 3) continue
      if (shared.length >= Math.min(boundary[a].length, boundary[b].length)) {
        throw new RangeError('Duplicate or nested cells')
      }
      const face = orderFace4(shared, points)
      cellFaces[a].push(faces.length)
      cellFaces[b].push(faces.length)
      faces.push(face)
      for (let j = 0; j < face.length; j++) {
        const v = face[j], u = face[(j + 1) % face.length]
        const low = Math.min(v, u), high = Math.max(v, u)
        const key = low * count + high
        let edge = edgeIds.get(key)
        if (edge === undefined) {
          edge = edges.length / 2
          edgeIds.set(key, edge)
          edges.push(low, high)
        }
        cellEdges[a].add(edge)
        cellEdges[b].add(edge)
      }
    }
  }
  for (let id = 0; id < boundary.length; id++) {
    if (boundary[id].length - cellEdges[id].size + cellFaces[id].length !== 2) {
      throw new RangeError('Cell boundary is not a closed convex polyhedron')
    }
  }
  return {
    vertices: points, edges: new Uint32Array(edges), faces, cells: boundary,
    cellFaces, cellEdges: cellEdges.map(indices => Array.from(indices)),
  }
}

export function box4(halfExtents = [1, 1, 1, 1]) {
  const vertices = [], cells = Array.from({ length: 8 }, () => [])
  for (let id = 0; id < 16; id++) {
    for (let axis = 0; axis < 4; axis++) {
      const side = (id >> axis) & 1
      vertices.push((side * 2 - 1) * positive(halfExtents[axis]))
      cells[axis * 2 + side].push(id)
    }
  }
  return polytope4(vertices, cells)
}

export function tesseract(halfSize = 1) {
  return box4([halfSize, halfSize, halfSize, halfSize])
}

// Cartesian product of two regular polygons in orthogonal XY and ZW planes.
export function duoprism4(p = 5, q = 3, radiusXY = 1, radiusZW = 1) {
  if (!Number.isSafeInteger(p) || p < 3 || !Number.isSafeInteger(q) || q < 3 ||
      !Number.isSafeInteger(p * q) || p * q > 0xffffffff) {
    throw new RangeError('Expected two polygon sizes >= 3 fitting 32-bit indices')
  }
  positive(radiusXY)
  positive(radiusZW)
  const vertices = new Float64Array(4 * p * q)
  const cells = Array.from({ length: p + q }, () => [])
  for (let i = 0; i < p; i++) {
    const a = 2 * Math.PI * i / p
    const x = Math.cos(a) * radiusXY, y = Math.sin(a) * radiusXY
    for (let j = 0; j < q; j++) {
      const b = 2 * Math.PI * j / q, v = i * q + j
      vertices[v * 4] = x
      vertices[v * 4 + 1] = y
      vertices[v * 4 + 2] = Math.cos(b) * radiusZW
      vertices[v * 4 + 3] = Math.sin(b) * radiusZW
      cells[i].push(v)
      cells[(i + p - 1) % p].push(v)
      cells[p + j].push(v)
      cells[p + (j + q - 1) % q].push(v)
    }
  }
  return polytope4(vertices, cells)
}

// Extrude a closed convex 3D polyhedron along W. Supply polygon faces, with
// coplanar triangles merged before extrusion to avoid artificial ridges.
export function extrude4(vertices3, faces3, halfDepth = 1) {
  positive(halfDepth)
  const n = vertices3.length / 3
  if (!Number.isInteger(n) || n < 4 || faces3.length < 4) throw new RangeError('Invalid 3D mesh')
  const vertices = new Float64Array(8 * n), cells = [[], []]
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < n; i++) {
      const id = i + n * side
      cells[side].push(id)
      for (let j = 0; j < 3; j++) vertices[4 * id + j] = vertices3[3 * i + j]
      vertices[4 * id + 3] = side === 0 ? -halfDepth : halfDepth
    }
  }
  for (const face of faces3) {
    const bottom = Array.from(face)
    if (bottom.length < 3 || bottom.some(id => !Number.isInteger(id) || id < 0 || id >= n)) {
      throw new RangeError('Invalid 3D face')
    }
    cells.push(bottom.concat(bottom.map(id => id + n)))
  }
  return polytope4(vertices, cells)
}

// Unit-circumradius regular polytopes. Each call returns independent buffers.
export function simplex4(radius = 1) {
  const k = Math.sqrt(5) / 4, w = -0.25
  const points = [k, k, k, w, k, -k, -k, w, -k, k, -k, w, -k, -k, k, w, 0, 0, 0, 1]
  const ids = [0, 1, 2, 3, 4]
  positive(radius)
  return polytope4(points.map(x => x * radius), ids.map(id => ids.filter(other => id !== other)))
}

function axialPoints(radius) {
  const vertices = []
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 4; k++) vertices.push((i >> 1) === k ? (i & 1 ? radius : -radius) : 0)
  }
  return vertices
}

export function crossPolytope4(radius = 1) {
  const cells = Array.from({ length: 16 }, (_, mask) =>
    [0, 1, 2, 3].map(axis => 2 * axis + ((mask >> axis) & 1)))
  return polytope4(axialPoints(positive(radius)), cells)
}

export function cell24(radius = 1) {
  const vertices = [], size = positive(radius) * Math.SQRT1_2
  const cells = Array.from({ length: 24 }, () => [])
  for (let a = 0; a < 8; a++) {
    for (let b = (a & ~1) + 2; b < 8; b++) {
      const id = vertices.length / 4
      cells[a].push(id)
      cells[b].push(id)
      const point = [0, 0, 0, 0]
      point[a >> 1] = a & 1 ? size : -size
      point[b >> 1] = b & 1 ? size : -size
      vertices.push(...point)
      for (let mask = 0; mask < 16; mask++) {
        if (((mask >> (a >> 1)) & 1) === (a & 1) && ((mask >> (b >> 1)) & 1) === (b & 1)) {
          cells[8 + mask].push(id)
        }
      }
    }
  }
  return polytope4(vertices, cells)
}

// The 600-cell consists of the 8 axial points, 16 hypercube vertices and
// 96 even permutations of signed golden-ratio coordinates. Each 4-clique of
// shortest edges forms a tetrahedral cell.
function build600() {
  const phi = (1 + Math.sqrt(5)) / 2
  const points = axialPoints(1)
  for (let mask = 0; mask < 16; mask++) {
    for (let j = 0; j < 4; j++) points.push(mask & (1 << j) ? 0.5 : -0.5)
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue
      const [k, l] = [0, 1, 2, 3].filter(x => x !== i && x !== j)
      const odd = (i + j - Number(i < j)) & 1
      for (let signs = 0; signs < 8; signs++) {
        const p = [0, 0, 0, 0]
        p[j] = signs & 1 ? 0.5 : -0.5
        p[odd ? l : k] = (signs & 2 ? 0.5 : -0.5) * phi
        p[odd ? k : l] = (signs & 4 ? 0.5 : -0.5) / phi
        points.push(...p)
      }
    }
  }
  const cells = [], forward = Array.from({ length: 120 }, () => new Set())
  for (let a = 0; a < 120; a++) {
    for (let b = a + 1; b < 120; b++) {
      let dot = 0
      for (let j = 0; j < 4; j++) dot += points[4 * a + j] * points[4 * b + j]
      if (Math.abs(dot - phi / 2) < 1e-12) forward[a].add(b)
    }
  }
  for (let a = 0; a < 120; a++) {
    for (const b of forward[a]) {
      for (const c of forward[b]) {
        if (!forward[a].has(c)) continue
        for (const d of forward[c]) {
          if (forward[a].has(d) && forward[b].has(d)) cells.push([a, b, c, d])
        }
      }
    }
  }
  return { points, cells }
}

let regular600

export function cell600(radius = 1) {
  positive(radius)
  if (!regular600) regular600 = build600()
  return polytope4(regular600.points.map(value => value * radius), regular600.cells)
}

// Geometric dual of the 600-cell. Each tetrahedron yields one vertex.
export function cell120(radius = 1) {
  positive(radius)
  if (!regular600) regular600 = build600()
  const vertices = [], cells = Array.from({ length: 120 }, () => [])
  for (const tetrahedron of regular600.cells) {
    const center = [0, 0, 0, 0]
    for (const v of tetrahedron) {
      cells[v].push(vertices.length / 4)
      for (let j = 0; j < 4; j++) center[j] += regular600.points[4 * v + j]
    }
    const scale = radius / Math.hypot(...center)
    for (const coordinate of center) vertices.push(coordinate * scale)
  }
  return polytope4(vertices, cells)
}

// At a vertex of a convex polygon the other vertices span less than a half
// turn. Order them by signed tetrahedral volume about an interior point.
// This orients each face outwards without normalizing, projecting or atan2.
function orderFace3(loop, points, ox, oy, oz, flat) {
  const a = 3 * loop[0]
  const x0 = points[a], y0 = points[a + 1], z0 = points[a + 2]
  let nx = x0 - ox, ny = y0 - oy, nz = z0 - oz
  const size = Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz))
  if (size === 0) return false
  const scale = size > 1e70 || size < 1e-70 ? 1 / size : 1
  if (flat) {
    // At a 2D tangency the centroid is coplanar. Any non-zero normal works.
    const i = 3 * loop[1], j = 3 * loop[2]
    const ux = (points[i] - x0) * scale, uy = (points[i + 1] - y0) * scale, uz = (points[i + 2] - z0) * scale
    const vx = (points[j] - x0) * scale, vy = (points[j + 1] - y0) * scale, vz = (points[j + 2] - z0) * scale
    nx = uy * vz - uz * vy
    ny = uz * vx - ux * vz
    nz = ux * vy - uy * vx
  } else {
    nx *= scale
    ny *= scale
    nz *= scale
  }
  for (let i = 2; i < loop.length; i++) {
    const id = loop[i], c = 3 * id
    const x = (points[c] - x0) * scale, y = (points[c + 1] - y0) * scale, z = (points[c + 2] - z0) * scale
    const dx = y * nz - z * ny, dy = z * nx - x * nz, dz = x * ny - y * nx
    let k = i
    while (k > 1) {
      const b = 3 * loop[k - 1]
      const orientation = (points[b] - x0) * dx + (points[b + 1] - y0) * dy + (points[b + 2] - z0) * dz
      if (orientation > 0) break
      if (orientation === 0) return false
      loop[k] = loop[k - 1]
      k--
    }
    loop[k] = id
  }
  return true
}

// The reusable path owns both scratch memory and the result, which is valid
// only until the next slice(). Use slice4() for an independent snapshot.
export function createSlicer4(mesh) {
  const { edges, cells, cellEdges } = mesh
  const nv = mesh.vertices.length / 4, ne = edges.length / 2
  const capacity = nv + ne
  const distances = new Float64Array(nv)
  const vertexHits = new Int32Array(nv), edgeHits = new Int32Array(ne)
  const points = new Float64Array(capacity * 3)
  // A convex 3D polyhedron has at most 3V-6 edges and 2V-4 triangles.
  const segments = new Uint32Array(capacity * 6), indices = new Uint32Array(capacity * 6)
  const loops = cells.map(() => [])
  const faces = []
  const coplanar = new Set()
  const result = { dimension: -1, vertices: points, edges: segments, triangles: indices, faces }
  let n, edgeCount, indexCount, ox, oy, oz

  function finish(dimension) {
    result.dimension = dimension
    if (result.vertices.length !== 3 * n) result.vertices = points.subarray(0, 3 * n)
    if (result.edges.length !== edgeCount) result.edges = segments.subarray(0, edgeCount)
    if (result.triangles.length !== indexCount) result.triangles = indices.subarray(0, indexCount)
    return result
  }

  function emit(loop, flat) {
    if (!orderFace3(loop, points, ox, oy, oz, flat)) return
    faces.push(loop)
    for (let j = 0; j < loop.length; j++) {
      const a = loop[j], b = loop[(j + 1) % loop.length]
      // Adjacent outward-facing polygons traverse a shared edge oppositely.
      if (a < b || flat) {
        segments[edgeCount++] = a
        segments[edgeCount++] = b
      }
      if (j > 0 && j + 1 < loop.length) {
        indices[indexCount++] = loop[0]
        indices[indexCount++] = a
        indices[indexCount++] = b
      }
    }
  }

  function slice(w = 0, vertices = mesh.vertices) {
    if (!Number.isFinite(w) || vertices.length !== 4 * nv) {
      throw new RangeError('Invalid slice coordinate or vertex count')
    }
    n = edgeCount = indexCount = faces.length = 0
    let low = Infinity, high = -Infinity
    for (let v = 0; v < nv; v++) {
      const i = v * 4
      if (!Number.isFinite(vertices[i]) || !Number.isFinite(vertices[i + 1]) ||
          !Number.isFinite(vertices[i + 2]) || !Number.isFinite(vertices[i + 3])) {
        throw new RangeError('Vertices must be finite')
      }
      low = Math.min(low, vertices[i + 3])
      high = Math.max(high, vertices[i + 3])
      distances[v] = vertices[i + 3] - w
    }
    if (low === high && w === low) throw new RangeError('Transformed polytope has no W extent')
    const precision = vertices instanceof Float32Array ? 2 ** -23 : 32 * Number.EPSILON
    const tolerance = Math.min((high - low) / 8, Math.max(Math.abs(low), Math.abs(high)) * precision)
    if (w < low - tolerance || w > high + tolerance) return finish(-1)
    let positiveSide = false, negativeSide = false
    vertexHits.fill(-1)
    for (let v = 0; v < nv; v++) {
      if (distances[v] > tolerance) positiveSide = true
      else if (distances[v] < -tolerance) negativeSide = true
      else {
        distances[v] = 0
        vertexHits[v] = n
        points[n * 3] = vertices[v * 4]
        points[n * 3 + 1] = vertices[v * 4 + 1]
        points[n * 3 + 2] = vertices[v * 4 + 2]
        n++
      }
    }
    const onPlane = n
    const crossing = positiveSide && negativeSide
    if (crossing) {
      // Intersect each edge only once. All incident cells reuse the same
      // integer index, so no coordinate hashing or vertex welding is needed.
      for (let e = 0; e < ne; e++) {
        const a = edges[e * 2], b = edges[e * 2 + 1]
        const da = distances[a], db = distances[b]
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const t = da / (da - db), s = -db / (da - db)
          edgeHits[e] = n
          for (let j = 0; j < 3; j++) {
            points[n * 3 + j] = vertices[a * 4 + j] * s + vertices[b * 4 + j] * t
          }
          n++
        } else edgeHits[e] = -1
      }
    }
    if (n <= 1) return finish(n - 1)
    if (n === 2) {
      segments[edgeCount++] = 0
      segments[edgeCount++] = 1
      return finish(1)
    }

    ox = oy = oz = 0
    for (let i = 3; i < n * 3; i += 3) {
      ox += points[i] - points[0]
      oy += points[i + 1] - points[1]
      oz += points[i + 2] - points[2]
    }
    ox = points[0] + ox / n
    oy = points[1] + oy / n
    oz = points[2] + oz / n
    if (!crossing && !cells.some(cell => cell.every(id => vertexHits[id] >= 0))) {
      // A supporting plane touching only one 2-face.
      const loop = loops[0]
      loop.length = n
      for (let j = 0; j < n; j++) loop[j] = j
      emit(loop, true)
      return finish(2)
    }
    if (onPlane >= 3) coplanar.clear()
    for (let c = 0; c < cells.length; c++) {
      const loop = loops[c]
      let size = 0
      if (onPlane) {
        const cell = cells[c]
        for (let j = 0; j < cell.length; j++) {
          const id = vertexHits[cell[j]]
          if (id >= 0) loop[size++] = id
        }
        // A whole 3-cell lies in the plane. Its neighbors supply the faces.
        if (size === cell.length) continue
      }
      const snapped = size
      if (crossing) {
        const boundary = cellEdges[c]
        for (let j = 0; j < boundary.length; j++) {
          const id = edgeHits[boundary[j]]
          if (id >= 0) loop[size++] = id
        }
      }
      if (size < 3) continue
      loop.length = size
      if (snapped === size) {
        // Both incident cells may produce the same coplanar face.
        const key = loop.slice().sort((a, b) => a - b).join(',')
        if (coplanar.has(key)) continue
        coplanar.add(key)
      }
      emit(loop, false)
    }
    return finish(3)
  }
  return { slice }
}

const slicers = new WeakMap()

export function slice4(mesh, w = 0, vertices = mesh.vertices) {
  let slicer = slicers.get(mesh)
  if (!slicer) slicers.set(mesh, slicer = createSlicer4(mesh))
  const section = slicer.slice(w, vertices)
  return {
    dimension: section.dimension,
    vertices: section.vertices.slice(),
    edges: section.edges.slice(),
    triangles: section.triangles.slice(),
    faces: section.faces.map(loop => loop.slice()),
  }
}

// offset is signed Euclidean distance, independent of the normal length.
// The returned frame maps world points to [sectionX, sectionY, sectionZ, offset].
export function slicePlane4(mesh, normal, offset = 0, vertices = mesh.vertices) {
  const frame = planeFrame4(normal)
  const section = slice4(mesh, offset, transformPoints4(vertices, frame))
  section.frame = frame
  section.offset = offset
  return section
}

function assertPoint4(point) {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
      !Number.isFinite(point[2]) || !Number.isFinite(point[3])) {
    throw new RangeError('A point or direction must have four finite components')
  }
}

// Compile supporting half-spaces once. The snapshot is independent of later
// mesh edits. Supplying world vertices also supports rotated and scaled hulls.
export function createConvexQuery4(mesh, vertices = mesh.vertices) {
  if (vertices.length !== mesh.vertices.length) throw new RangeError('Vertex count mismatch')
  const n = vertices.length / 4, center = vec4()
  const local = new Float64Array(vertices)
  const points = Array.from({ length: n }, (_, i) => local.subarray(4 * i, 4 * i + 4))
  let scale = 0
  for (const point of points) {
    assertPoint4(point)
    for (let k = 0; k < 4; k++) {
      center[k] += point[k] / n
      scale = Math.max(scale, Math.abs(point[k]))
    }
  }
  for (const p of points) sub4(p, center, p)
  const epsilon = scale * (vertices instanceof Float32Array ? 2e-6 : 128 * Number.EPSILON)
  const offset = new Float64Array(mesh.cells.length)
  const normals = mesh.cells.map((cell, index) => {
    const anchor = points[cell[0]], basis = []
    const residual = vec4(), projection = vec4()
    for (let i = 1; i < cell.length && basis.length < 3; i++) {
      sub4(points[cell[i]], anchor, residual)
      for (const axis of basis) {
        scale4(axis, dot4(residual, axis), projection)
        sub4(residual, projection, residual)
      }
      if (length4(residual) > epsilon) basis.push(normalize4(residual))
    }
    if (basis.length !== 3) throw new RangeError('Cell does not span three dimensions')
    const normal = normalize4(cross4(basis[0], basis[1], basis[2]))
    if (dot4(normal, anchor) < 0) scale4(normal, -1, normal)
    const d = dot4(normal, anchor)
    if (!(d > epsilon)) throw new RangeError('Expected a full-dimensional convex polytope')
    for (const id of cell) {
      if (Math.abs(dot4(normal, points[id]) - d) > epsilon) {
        throw new RangeError('Cell vertices are not coplanar')
      }
    }
    for (const p of points) {
      if (dot4(normal, p) > d + epsilon) throw new RangeError('Non-convex polytope')
    }
    offset[index] = d
    return normal
  })
  const relative = vec4(), unit = vec4()

  function contains(point) {
    assertPoint4(point)
    sub4(point, center, relative)
    for (let i = 0; i < normals.length; i++) {
      if (dot4(normals[i], relative) > offset[i] + epsilon) return false
    }
    return true
  }

  // Intersect the ray interval with every half-space. Return the first
  // boundary crossing, which is an exit for a ray starting strictly inside.
  function raycast(origin, direction, maxDistance = Infinity) {
    assertPoint4(origin)
    assertPoint4(direction)
    if (!(maxDistance >= 0 && typeof maxDistance === 'number')) throw new RangeError('Invalid distance')
    positive(length4(direction))
    normalize4(direction, unit)
    sub4(origin, center, relative)
    let enter = -Infinity, exit = Infinity, entryCell = -1, exitCell = -1, boundary = -1
    let outside = false
    for (let i = 0; i < normals.length; i++) {
      const normal = normals[i]
      let gap = offset[i] - dot4(normal, relative)
      if (Math.abs(gap) <= epsilon) {
        gap = 0
        if (boundary < 0) boundary = i
      } else if (gap < 0) outside = true
      const speed = dot4(normal, unit)
      if (Math.abs(speed) < 32 * Number.EPSILON) {
        if (gap < 0) return null
        continue
      }
      const distance = gap / speed
      if (speed < 0 && distance > enter) {
        enter = distance
        entryCell = i
      } else if (speed > 0 && distance < exit) {
        exit = distance
        exitCell = i
      }
      if (exit < 0 || enter > exit + epsilon || enter > maxDistance + epsilon) return null
    }
    const inside = !outside && boundary < 0
    const cell = outside ? entryCell : inside ? exitCell : boundary
    const distance = outside ? enter : inside ? exit : 0
    if (cell < 0 || distance > maxDistance + epsilon || distance < 0) return null
    const point = vec4()
    for (let i = 0; i < 4; i++) point[i] = origin[i] + distance * unit[i]
    return { distance, point, normal: normals[cell].slice(), cell, inside }
  }

  return { contains, raycast }
}
