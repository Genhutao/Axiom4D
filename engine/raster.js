// Flat, opaque triangles for the Canvas 2D fallback. Sampling is at pixel
// centers with top/left inclusion and bottom/right exclusion, like a GPU.
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1

function pack(r, g, b) {
  const red = Math.round(r * 255), green = Math.round(g * 255), blue = Math.round(b * 255)
  return littleEndian
    ? (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0
    : ((red << 24) | (green << 16) | (blue << 8) | 255) >>> 0
}

// Shift sample centers to integer coordinates. A common 8-bit subpixel grid
// keeps shared vertices identical even for different homogeneous W scales.
function sampleCoord(x) {
  return Math.round(x * 256) / 256 - .5
}

function rasterize(pixels, depth, width, height, ax, ay, az, bx, by, bz, cx, cy, cz, color) {
  // Always evaluate an edge from its upper endpoint. Both adjacent faces
  // therefore obtain exactly the same intersection at every scanline.
  let tmp
  if (ay > by) {
    tmp = ay; ay = by; by = tmp
    tmp = ax; ax = bx; bx = tmp
    tmp = az; az = bz; bz = tmp
  }
  if (by > cy) {
    tmp = by; by = cy; cy = tmp
    tmp = bx; bx = cx; cx = tmp
    tmp = bz; bz = cz; cz = tmp
  }
  if (ay > by) {
    tmp = ay; ay = by; by = tmp
    tmp = ax; ax = bx; bx = tmp
    tmp = az; az = bz; bz = tmp
  }
  const first = Math.max(0, Math.ceil(ay)), last = Math.min(height, Math.ceil(cy))
  if (first >= last) return
  const abx = bx - ax, aby = by - ay, acx = cx - ax, acy = cy - ay
  const area = abx * acy - acx * aby
  if (area === 0) return
  const bcx = cx - bx, bcy = cy - by

  // Window depth is affine in screen space after the perspective divide.
  // Do not interpolate clip Z or divide by the interpolated W a second time.
  const dzdx = ((bz - az) * acy - (cz - az) * aby) / area
  const dzdy = ((cz - az) * abx - (bz - az) * acx) / area
  const clipped = Math.abs(az) > 1 || Math.abs(bz) > 1 || Math.abs(cz) > 1
  for (let y = first; y < last; y++) {
    // Multiply the two grid-aligned deltas before division. A pre-rounded
    // slope can move an exact pixel-center crossing just past ceil's boundary.
    const ac = ax + (y - ay) * acx / acy
    const other = y < by ? ax + (y - ay) * abx / aby : bx + (y - by) * bcx / bcy
    const left = Math.max(0, Math.ceil(area > 0 ? ac : other))
    const right = Math.min(width, Math.ceil(area > 0 ? other : ac))
    if (left >= right) continue
    const offset = y * width, end = offset + right
    let z = az + (left - ax) * dzdx + (y - ay) * dzdy
    if (clipped) {
      for (let i = offset + left; i < end; i++, z += dzdx) {
        const value = Math.fround(z)
        if (value >= -1 && value <= 1 && value < depth[i]) {
          depth[i] = value
          pixels[i] = color
        }
      }
    } else {
      for (let i = offset + left; i < end; i++, z += dzdx) {
        const value = Math.fround(z)
        if (value < depth[i]) {
          depth[i] = value
          pixels[i] = color
        }
      }
    }
  }
}

export class SoftwareRaster {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d', { alpha: true })
    if (!this.ctx) throw new Error('Canvas 2D is unavailable')
    this.image = this.pixels = this.depth = null
    this.width = this.height = 0
  }

  begin(width, height) {
    if (!this.ctx) throw new Error('Rasterizer is disposed')
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError('Expected positive integer framebuffer dimensions')
    }
    if (this.width !== width || this.height !== height) {
      const image = this.ctx.createImageData(width, height)
      const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, width * height)
      const depth = new Float32Array(width * height)
      this.width = width
      this.height = height
      this.image = image
      this.pixels = pixels
      this.depth = depth
    }
    this.pixels.fill(0)
    this.depth.fill(Infinity)
  }

  draw(buffer, count) {
    if (!this.image) throw new Error('Call begin() before drawing')
    if (!Number.isInteger(count) || count < 0 || count % 3 || count * 7 > buffer.length) {
      throw new RangeError('Expected complete triangles in a 7-float vertex buffer')
    }
    const { pixels, depth, width, height } = this
    const halfW = width * .5, halfH = height * .5
    for (let i = 0, end = count * 7; i < end; i += 21) {
      const aw = buffer[i + 3], bw = buffer[i + 10], cw = buffer[i + 17]
      if (!(aw > 0 && bw > 0 && cw > 0) || !Number.isFinite(aw + bw + cw)) continue
      const ax = buffer[i] / aw, bx = buffer[i + 7] / bw, cx = buffer[i + 14] / cw
      if ((ax < -1 && bx < -1 && cx < -1) || (ax > 1 && bx > 1 && cx > 1)) continue
      const ay = buffer[i + 1] / aw, by = buffer[i + 8] / bw, cy = buffer[i + 15] / cw
      if ((ay < -1 && by < -1 && cy < -1) || (ay > 1 && by > 1 && cy > 1)) continue
      const az = buffer[i + 2] / aw, bz = buffer[i + 9] / bw, cz = buffer[i + 16] / cw
      if ((az < -1 && bz < -1 && cz < -1) || (az > 1 && bz > 1 && cz > 1)) continue
      if (!Number.isFinite(ax + bx + cx + ay + by + cy + az + bz + cz)) continue
      rasterize(pixels, depth, width, height,
        sampleCoord((1 + ax) * halfW), sampleCoord((1 - ay) * halfH), az,
        sampleCoord((1 + bx) * halfW), sampleCoord((1 - by) * halfH), bz,
        sampleCoord((1 + cx) * halfW), sampleCoord((1 - cy) * halfH), cz,
        pack(buffer[i + 4], buffer[i + 5], buffer[i + 6]))
    }
  }

  end() {
    if (!this.image) throw new Error('Call begin() before presenting')
    this.ctx.putImageData(this.image, 0, 0)
  }

  dispose() {
    this.ctx = this.image = this.pixels = this.depth = null
    this.width = this.height = 0
  }
}
