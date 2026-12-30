import test from 'node:test'
import assert from 'node:assert/strict'
import { SoftwareRaster } from '../engine/raster.js'

const red = [1, 0, 0], green = [0, 1, 0], blue = [0, 0, 1]
const empty = [0, 0, 0, 0]
function rgba(color) {
  return [...color.map(v => Math.round(v * 255)), 255]
}

// A Canvas 2D host with non-zero byte offsets catches accidental writes
// outside the ImageData view. All assertions inspect presented RGBA bytes.
function target(width, height) {
  const ctx = {
    allocations: 0, frames: 0, image: null,
    createImageData(w, h) {
      this.allocations++
      const storage = new Uint8ClampedArray(w * h * 4 + 8).fill(41)
      return { width: w, height: h, data: storage.subarray(4, -4) }
    },
    putImageData(image, x, y) {
      assert.equal(x, 0)
      assert.equal(y, 0)
      const bytes = new Uint8Array(image.data.buffer)
      assert.deepEqual([...bytes.slice(0, 4)], [41, 41, 41, 41])
      assert.deepEqual([...bytes.slice(-4)], [41, 41, 41, 41])
      this.frames++
      this.image = image
    },
  }
  const raster = new SoftwareRaster({
    getContext(kind, options) {
      assert.equal(kind, '2d')
      assert.equal(options.alpha, true)
      return ctx
    },
  })
  const pixel = (x, y) => {
    const pos = 4 * (y * ctx.image.width + x)
    return [...ctx.image.data.subarray(pos, pos + 4)]
  }
  raster.begin(width, height)
  return { ctx, raster, pixel }
}

function triangle(vertices, color) {
  const result = []
  for (const [x, y, z = 0, w = 1] of vertices) result.push(x * w, y * w, z * w, w, ...color)
  return result
}

function draw(raster, ...triangles) {
  const buffer = new Float32Array(triangles.flat())
  raster.draw(buffer, buffer.length / 7)
}

function quad(color, left = 0, right = left, size = 1) {
  const a = [-size, size, left, .25], b = [size, size, right, 8]
  const c = [size, -size, right, 4], d = [-size, -size, left, 2]
  return [triangle([a, b, c], color), triangle([a, c, d], color)]
}

test('software raster begins transparent, converts channels, reuses storage and resets depth on resize', () => {
  const { raster, ctx, pixel } = target(9, 7)
  raster.end()
  assert.ok(ctx.image.data.every(n => n === 0))
  const image = ctx.image
  const color = [1, .5, .25]
  draw(raster, ...quad(color, -1))
  raster.end()
  assert.deepEqual(pixel(4, 3), rgba(color))
  raster.begin(9, 7)
  draw(raster, ...quad(blue, 1))
  raster.end()
  assert.equal(ctx.allocations, 1)
  assert.equal(ctx.image, image)
  assert.deepEqual(pixel(8, 6), rgba(blue))
  raster.begin(7, 9)
  raster.end()
  assert.equal(ctx.allocations, 2)
  assert.equal(ctx.frames, 4)
  assert.equal(ctx.image.width, 7)
  assert.equal(ctx.image.height, 9)
  assert.ok(ctx.image.data.every(n => n === 0))
})

test('both windings, flipped Y and shared pixel-center diagonal obey top-left ownership', () => {
  const n = 17, { raster, pixel } = target(n, n)
  const a = [-1, 1], b = [1, 1], c = [1, -1], d = [-1, -1]
  for (const order of [0, 1]) {
    for (const reverse of [0, 1]) {
      const first = triangle(reverse ? [c, b, a] : [a, b, c], red)
      const second = triangle(reverse ? [d, c, a] : [a, c, d], green)
      raster.begin(n, n)
      draw(raster, ...(order ? [second, first] : [first, second]))
      raster.end()
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) assert.deepEqual(pixel(x, y), rgba(x >= y ? red : green))
      }
    }
  }
})

test('arbitrary clipped subpixel polygons have identical coverage with either triangulation', () => {
  const w = 37, h = 19, { raster, ctx } = target(w, h)
  for (let i = 0; i < 47; i++) {
    const x = Math.sin(i * 2.17), y = Math.cos(i * .87)
    const a = [-1.45 + x, .13 + y, .5, 8], b = [.2 + x, 1.5 + y, .5, 4]
    const c = [.95 + x, -.4 + y, .5, .5], d = [-.4 + x, -1.6 + y, .5, .0625]
    raster.begin(w, h)
    draw(raster, triangle([a, b, c], green), triangle([d, c, a], green))
    raster.end()
    const expected = ctx.image.data.slice()
    raster.begin(w, h)
    draw(raster, triangle([a, d, b], green), triangle([b, c, d], green))
    raster.end()
    assert.deepEqual(ctx.image.data, expected)
  }
})

test('non-binary slopes through pixel centers agree with an independent integer edge test', () => {
  const n = 32, { raster, pixel } = target(n, n)
  const corners = [[-2, -6], [34, 22], [27, 32]]
  const normalized = corners.map(([x, y]) => [(x + .5) / n * 2 - 1, 1 - (y + .5) / n * 2])
  draw(raster, triangle(normalized, blue))
  raster.end()
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const inside = corners.every(([ax, ay], i) => {
        const [bx, by] = corners[(i + 1) % 3]
        const edge = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
        return edge > 0 || edge === 0 && (by < ay || by === ay && bx > ax)
      })
      assert.deepEqual(pixel(x, y), inside ? rgba(blue) : empty)
    }
  }
})

test('crossing surfaces use affine NDC depth, positive W and a shared depth test across draw calls', () => {
  const { raster, pixel } = target(26, 12)
  for (const order of [0, 1]) {
    const a = quad(green, -1, 1), b = quad(red, 0)
    raster.begin(26, 12)
    draw(raster, ...(order ? a : b))
    draw(raster, ...(order ? b : a))
    draw(raster, ...quad(blue, 0))
    raster.end()
    for (let i = 0; i < 26; i++) {
      assert.deepEqual(pixel(i, 0), rgba(i < 13 ? green : red))
      assert.deepEqual(pixel(i, 11), rgba(i < 13 ? green : red))
    }
  }
})

test('near and far clipping preserve the valid part of otherwise out-of-bounds triangles', () => {
  const { raster, pixel } = target(16, 8)
  draw(raster, ...quad(green, -2, 2))
  draw(raster, ...quad(red, -1.01))
  draw(raster, ...quad(blue, 1.01))
  raster.end()
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 16; x++) assert.deepEqual(pixel(x, y), x >= 4 && x < 12 ? rgba(green) : empty)
  }
  raster.begin(16, 8)
  draw(raster, ...quad(blue, .33, .33, 100000))
  raster.end()
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 16; x++) assert.deepEqual(pixel(x, y), rgba(blue))
  }
})

test('separate clipped triangles can fill one pixel without reading unused buffer capacity', () => {
  const { raster, pixel } = target(1, 1)
  const solid = triangle([[-2, 2, .6], [2, 2, .6], [0, -2, .6]], green)
  const hidden = triangle([[-2, 2, -.6], [2, 2, -.6], [0, -2, -.6]], red)
  raster.draw(new Float32Array([...solid, ...hidden]), 3)
  raster.end()
  assert.deepEqual(pixel(0, 0), rgba(green))
  raster.draw(new Float32Array(hidden), 3)
  raster.end()
  assert.deepEqual(pixel(0, 0), rgba(red))
})

test('degenerate, wholly invisible and invalid vertices emit no fragments', () => {
  const { raster, ctx } = target(32, 32)
  draw(raster,
    triangle([[0, 0], [.5, .5], [-1, -1]], red),
    triangle([[0, 0], [0, 0], [0, 0]], green),
    triangle([[0, -.1], [1, -.1], [.3, -.1]], red),
    triangle([[-2, 1], [-3, -1], [-4, 0]], blue),
    triangle([[0, 2], [1, 5], [-1, 20]], red),
    triangle([[-1, 1, 0, 0], [1, 1], [0, -1]], green),
    triangle([[NaN, 1], [1, 1], [0, -1]], blue))
  raster.draw(new Float32Array(0), 0)
  raster.end()
  assert.ok(ctx.image.data.every(n => n === 0))
})

test('malformed frames, partial triangles and use after disposal fail predictably', () => {
  assert.throws(() => new SoftwareRaster({ getContext: () => null }), /unavailable/)
  const { raster } = target(2, 2)
  const vertices = new Float32Array(21)
  assert.throws(() => raster.begin(0, 5), RangeError)
  assert.throws(() => raster.begin(2, 1.5), RangeError)
  assert.throws(() => raster.draw(vertices, 2), RangeError)
  assert.throws(() => raster.draw(vertices, 6), RangeError)
  raster.dispose()
  raster.dispose()
  assert.throws(() => raster.draw(vertices, 3), /begin/)
  assert.throws(() => raster.begin(1, 1), /disposed/)
  assert.throws(() => raster.end(), /begin/)
})
