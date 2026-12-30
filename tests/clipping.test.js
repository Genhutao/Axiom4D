import test from 'node:test'
import assert from 'node:assert/strict'
import { Camera4, clipSegment } from '../engine/camera.js'
import { Renderer4 } from '../engine/renderer.js'
import { rotation4 } from '../engine/math.js'

function recorder(camera = new Camera4()) {
  const backend = {
    name: 'projection test',
    begin() { this.lines = []; this.faces = []; this.calls = 0 },
    line(...args) { this.lines.push(args) },
    triangle(...args) { this.faces.push(args) },
    flush() {}, dispose() {},
  }
  return new Renderer4({ width: 800, height: 600 }, { backend }).begin(camera)
}

function close(a, b, eps = 1e-8) {
  assert.ok(Math.abs(a - b) < eps, a + ' != ' + b)
}

test('the mathematical near plane is included consistently for points, lines, and faces', () => {
  const camera = new Camera4()
  const z = camera.distance3 - camera.near3
  const point = [0, 0, z, 0]
  const projected = camera.project(point)
  close(projected[0], 400)
  close(projected[1], 300)
  close(camera.unproject(400, 300, z)[2], z)
  const r = recorder(camera)
  const mesh = { vertices: [...point, .01, 0, z, 0, 0, .01, z, 0], triangles: [0, 1, 2], edges: [0, 1] }
  const stats = r.mesh(mesh, { pointSize: 1 }).end()
  assert.deepEqual([stats.points, stats.lines, stats.triangles], [3, 1, 1])
  assert.equal(camera.project([0, 0, z + 1e-10, 0]), null)
  assert.equal(camera.unproject(400, 300, z + 1e-10), null)
  const outside = r.begin().mesh(mesh, { pointSize: 1, position: [0, 0, 1e-10, 0] }).end()
  assert.equal(outside.points + outside.lines + outside.triangles, 0)
})

test('4D boundary tolerates subtraction error without ever admitting a zero eye depth', () => {
  const c = new Camera4({ distance4: 5.1, near4: .1 })
  assert.ok(c.project([.01, 0, 0, 5]))
  assert.ok(c.unproject(400, 300, 0, 5))
  assert.equal(c.project([.01, 0, 0, 5.0000000001]), null)
  const tiny = new Camera4({ near3: 1e-20, near4: 1e-20 })
  assert.equal(tiny.project([0, 0, 0, tiny.distance4]), null)
  assert.equal(tiny.project([0, 0, tiny.distance3, 0]), null)
  assert.equal(tiny.unproject(400, 300, tiny.distance3, 0), null)
})

test('rotated and translated cameras round-trip points on their 3D near plane', () => {
  for (const orthographic of [false, true]) {
    const camera = new Camera4({
      near3: .1, yaw: .4, pitch: .6, orthographic,
      position: [.5, .1, -.7, 7], view: rotation4([1, 2, 3, 4, 5, 6]),
    })
    for (let i = 0; i < 100; i++) {
      const w = 3 * Math.cos(i)
      const depth = (camera.distance3 - camera.near3) * (orthographic ? 1 : (camera.distance4 - w) / camera.distance4)
      const p = camera.unproject(200 + i, 350 - i, depth, w)
      assert.ok(p)
      const screen = camera.project(p)
      assert.ok(screen)
      close(screen[0], 200 + i)
      close(screen[1], 350 - i)
    }
  }
})

test('a point on both near planes survives the first perspective subtraction and rotation', () => {
  for (const near4 of [.1, .08, .01, .001]) {
    const c = new Camera4({
      near4, near3: .1, yaw: .4, pitch: .6, position: [.5, .1, -.7, 7],
      view: rotation4([1, 2, 3, 4, 5, 6]),
    })
    const w = c.distance4 - near4
    const z = (c.distance3 - c.near3) * near4 / c.distance4
    for (let i = 0; i < 200; i++) {
      const p = c.unproject(230 + i, 350 - i, z, w)
      assert.ok(p)
      const pixel = c.project(p)
      assert.ok(pixel)
      close(pixel[0], 230 + i, 1e-6)
      close(pixel[1], 350 - i, 1e-6)
    }
    assert.equal(c.unproject(400, 300, z + 1e-9, w), null)
  }
})

test('reversing extreme segments preserves intersections and the public clipping interval', () => {
  const r = recorder(), eye = [.01, 0, 0, 0]
  for (const d of [1e8, 1e16, 1e20]) {
    for (const [outside, x] of [[[.01, 0, d, 0], 550], [[.01, 0, 0, d], 493.75]]) {
      r.begin()
      r.line(outside, eye, 0xff0000, 1, 1, 0, 0x0000ff)
      r.line(eye, outside, 0x0000ff, 1, 1, 0, 0xff0000)
      const [a, b] = r.driver.lines
      assert.equal(r.driver.lines.length, 2)
      close(a[0], x)
      close(a[2], 401.5)
      close(b[2], x)
      close(b[0], 401.5)
      assert.equal(a[4], b[8])
      assert.equal(a[8], b[4])
    }
  }
  const t = []
  const camera = new Camera4({ near4: 1, near3: 1 })
  assert.ok(clipSegment(camera, [0, 0, 6, 0, 0, 0, 1, 3], 0, 4, t))
  assert.deepEqual(t, [1/3, .75])
})

test('two near planes crossing close to one endpoint retain the stricter plane in either direction', () => {
  const r = recorder()
  const a = [.28825546707957983, -.33259138953872025, .21358413808047771, 1.0817102985456586]
  const b = [.019473965093493462, .02535404448863119, -226.77538179908666, 1939518687148796]
  r.line(a, b, 0xffffff)
  r.line(b, a, 0xffffff)
  const [first, second] = r.driver.lines
  assert.equal(r.driver.lines.length, 2)
  close(first[0], second[2])
  close(first[1], second[3])
  close(first[2], second[0])
  close(first[3], second[1])
})

test('screen-space clipping retains huge crossing spans and keeps float32 submissions finite', () => {
  const r = recorder()
  r.stroke(-1e20, 100, 1e20, 100, 0xffffff)
  r.stroke(100, 1e20, 100, -1e20, 0xffffff)
  r.stroke(-1e20, -1e20, 1e20, 1e20, 0xffffff)
  assert.deepEqual(r.driver.lines[0].slice(0, 4), [-2, 100, 802, 100])
  assert.deepEqual(r.driver.lines[1].slice(0, 4), [100, 602, 100, -2])
  assert.deepEqual(r.driver.lines[2].slice(0, 4), [-2, -2, 602, 602])
  r.triangle(-1e50, -1e50, 1e50, -1e50, 0, 1e50, 0xff0000, 1, 0x00ff00, 0x0000ff)
  assert.ok(r.driver.faces.length >= 2)
  for (const values of r.driver.faces) {
    assert.ok(values.every(x => Number.isFinite(Math.fround(x))))
    for (let j = 0; j < 6; j += 2) {
      assert.ok(values[j] >= 0 && values[j] <= 800)
      assert.ok(values[j + 1] >= 0 && values[j + 1] <= 600)
    }
  }
})

test('clipped polygons interpolate vertex RGB instead of replacing the face with a flat color', () => {
  const colors = [0xff0000, 0x00ff00, 0x0000ff]
  for (const orthographic of [false, true]) {
    const camera = new Camera4({ orthographic, near4: 1, near3: 1 })
    const r = recorder(camera)
    const vertices = [-.1, 0, 0, 0, .1, 0, 0, 0, 0, .08, orthographic ? 14 : 0, orthographic ? 0 : 8]
    r.mesh({ vertices, faces: [[0, 1, 2]] }, { vertexColor: i => colors[i] })
    assert.equal(r.driver.faces.length, 2)
    const emitted = new Set(r.driver.faces.flatMap(f => [f[6], f[8], f[9]]))
    assert.deepEqual(emitted, new Set([0xff0000, 0x00ff00, 0x800080, 0x008080]))
  }
})

test('a vertex shared by a clipping plane is emitted once and tangent points do not become faces', () => {
  const r = recorder(new Camera4({ near4: 1 }))
  const mesh = { vertices: [0, .1, 0, 4, -.1, 0, 0, 0, .1, 0, 0, 8], faces: [[0, 1, 2]] }
  assert.equal(r.mesh(mesh).end().triangles, 1)
  mesh.vertices[7] = 8
  assert.equal(r.begin().mesh(mesh).end().triangles, 0)
})

test('invalid pose, nonfinite projection and unrepresentable outputs never leak infinity', () => {
  for (const pose of [{ yaw: NaN }, { pitch: Infinity }, { offsetX: NaN }, { offsetY: -Infinity },
    { position: [1, 2, 3] }, { view: [0, 0, 1] }, { zoom: 1e307 }]) {
    assert.throws(() => new Camera4(pose), RangeError)
  }
  const c = new Camera4()
  for (const p of [[1e308, 0, 0, 0], [NaN, 0, 0, 0], [0, 0, -1e308, 0], [0, 0, 0, -1e308]]) {
    assert.equal(c.project(p), null)
  }
  const out = new Float32Array([1, 2, 3, 4])
  assert.equal(c.project([1e38, 0, 0, 0], out), null)
  assert.equal(c.unproject(1e45, 0, 0, 0, out), null)
  assert.equal(c.unproject(0, 0, NaN), null)
  assert.deepEqual([...out], [1, 2, 3, 4])
})

test('mesh indices never access vertices left over from a previous submission', () => {
  const r = recorder()
  r.mesh({ vertices: [-.2, 0, 0, 0, .2, 0, 0, 0, 0, .2, 0, 0] }).end()
  for (const invalid of [
    { triangles: [0, 1, 2] }, { edges: [0, 1] }, { faces: [[0, 1, 2]] },
    { edges: [0, -.5] }, { triangles: [0, 0, -1] }, { faces: [[0, 0, NaN]] },
    { triangles: [0, 0] }, { edges: [0] }, { faces: [[0, 0]] },
  ]) {
    assert.throws(() => r.begin().mesh({ vertices: [0, 0, 0, 0], ...invalid }), RangeError)
  }
  assert.throws(() => r.begin().mesh({ vertices: [], edges: [0, 1] }), RangeError)
})
