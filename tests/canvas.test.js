import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Camera4 } from '../engine/camera.js'
import { Renderer4, mixColor } from '../engine/renderer.js'
import { cell120, cell600, tesseract } from '../engine/geometry.js'
import { rotation4 } from '../engine/math.js'

function surface() {
  const ctx = {
    paths: [], strokes: [], circles: [], gradients: 0,
    setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, stroke() {},
    createLinearGradient() { this.gradients++; return { addColorStop() {} } },
    moveTo(x, y) { this.path = [[x, y]] },
    lineTo(x, y) {
      if (this.path.length === 1) this.strokes.push([this.path[0], [x, y]])
      this.path.push([x, y])
    },
    closePath() { this.paths.push(this.path); this.strokes.pop() },
    arc(x, y, radius) { this.circles.push([x, y, radius]) },
  }
  const canvas = { width: 1024, height: 768, getContext: name => name === '2d' ? ctx : null }
  return { renderer: new Renderer4(canvas, { backend: 'canvas' }), ctx }
}

const style = {
  matrix: rotation4([0.37, 0.21, 1.4, 0.22, 0.3, 0.06]),
  vertexColor: (i, w) => mixColor(0x51f3ff, 0xc68aff, 0.5 + 0.4 * w),
  faceOpacity: 0.016, lineWidth: 1.05, lineOpacity: 0.61,
  glow: 1, pointSize: 3, highlight: true,
}

test('Canvas dense batching preserves every projected edge, polygon and highlighted point', () => {
  for (const mesh of [cell120(1.72), cell600(1.72)]) {
    const { renderer, ctx } = surface()
    const stats = renderer.begin(new Camera4({ zoom: 0.68 })).mesh(mesh, style).end()
    assert.equal(stats.lines, mesh.edges.length / 2)
    assert.equal(stats.triangles, mesh.faces.reduce((n, f) => n + f.length - 2, 0))
    assert.equal(stats.points, mesh.vertices.length / 2)
    assert.equal(ctx.paths.length, mesh.faces.length)
    assert.equal(ctx.circles.length, stats.points)
    assert.equal(ctx.strokes.length, stats.lines)
    assert.equal(ctx.gradients, 0)
    assert.ok(stats.calls < 180, 'expected a limited number of grouped canvas paths')
    assert.equal(ctx.lineCap, 'round')
    assert.equal(ctx.globalAlpha, 1)
    const expected = []
    const point = i => [renderer.screen[2*i], renderer.screen[2*i+1]]
    for (let i = 0; i < mesh.edges.length; i += 2) {
      expected.push([point(mesh.edges[i]), point(mesh.edges[i+1])])
    }
    assert.deepEqual(ctx.strokes.sort(), expected.sort())
    for (const path of ctx.paths) {
      let area = 0
      for (let i = 0; i < path.length; i++) {
        const a = path[i], b = path[(i+1) % path.length]
        area += a[0] * b[1] - a[1] * b[0]
      }
      assert.ok(area > -1e-6)
    }
  }
})

test('Canvas dense path honors disabled layers and subsequent immediate-mode drawing', () => {
  const { renderer, ctx } = surface()
  const mesh = cell120()
  renderer.begin().mesh(mesh, { faceOpacity: 0, lineWidth: 0, pointSize: 4, pointColor: 0x00ff00 })
  assert.equal(ctx.paths.length + ctx.strokes.length, 0)
  assert.equal(ctx.circles.length, 600)
  assert.equal(ctx.fillStyle, '#00ff00')
  renderer.stroke(1, 2, 10, 20, 0xff0000, 0.8, 1.25, 2, 0x00ff00)
  renderer.triangle(1, 2, 3, 4, 5, 6, 0xff0000, 0.8, 0x00ff00)
  const stats = renderer.end()
  assert.equal(ctx.gradients, 2)
  assert.equal(stats.calls, 5)
  assert.equal(stats.lines, 1)
  assert.equal(stats.triangles, 1)
  const next = renderer.begin().mesh(mesh, { color: 0x123456, glow: 3, faceOpacity: 0 }).end()
  assert.equal(next.points, 0)
  assert.equal(next.calls, 2)
  assert.equal(ctx.strokeStyle, '#123456')
  assert.equal(ctx.globalAlpha, 1)
})

test('Canvas uses the regular path for small meshes, clipped vertices and partially offscreen shapes', () => {
  const { renderer, ctx } = surface()
  renderer.begin().mesh(tesseract(), style).end()
  assert.ok(ctx.gradients > 0)
  assert.equal(ctx.circles.length, 0)
  const dense = cell600(1.72)
  for (const position of [[0, 0, 0, 4.8], [2, 0, 0, 0]]) {
    const reference = surface().renderer
    reference.driver._denseMesh = undefined
    const options = { ...style, position }
    const actual = renderer.begin().mesh(dense, options).end()
    const expected = reference.begin().mesh(dense, options).end()
    assert.deepEqual(actual, expected)
    assert.equal(ctx.circles.length, 0)
  }
})
