// Shared local-coordinate kernel for axis-aligned and oriented 4D collisions.
const ZERO = [0, 0, 0, 0]
const MISS = Infinity
const ROUND = 32 * Number.EPSILON

// Minkowski difference of any pair here is an axis-aligned box dilated by a
// ball. For two balls h = 0. For two boxes r = 0. Normals point from B to A.
export class RoundedPair4 {
  constructor() {
    this.p = new Float64Array(4)
    this.v = new Float64Array(4)
    this.h = new Float64Array(4)
    this.n = new Float64Array(4)
    this.breakpoints = new Float64Array(10)
    this.r = 0
    this.depth = 0
  }

  set(a, b, velocityA, velocityB) {
    this.r = a.radius + b.radius
    const ha = a.radius ? ZERO : a.halfExtents
    const hb = b.radius ? ZERO : b.halfExtents
    for (let k = 0; k < 4; k++) {
      this.p[k] = a.position[k] - b.position[k]
      this.h[k] = ha[k] + hb[k]
      this.v[k] = velocityA[k] - velocityB[k]
    }
  }

  axisNormal(axis, sign) {
    this.n.fill(0)
    this.n[axis] = sign
  }

  // For an interior point push through the nearest face. Coincident balls
  // use the opposite relative velocity, avoiding an arbitrary lateral kick.
  overlap() {
    const { p, h, r, n, v } = this
    let d2 = 0, gap = Infinity, axis = 0
    for (let k = 0; k < 4; k++) {
      const g = h[k] - Math.abs(p[k])
      if (g < gap) { gap = g; axis = k }
      n[k] = g < 0 ? (p[k] < 0 ? g : -g) : 0
      d2 += n[k] * n[k]
    }
    // Allow a few ulps at a touching face. For a box-box test r is
    // exactly zero, so a relative tolerance on r alone cannot help.
    if (d2 > r * r * (1 + ROUND)) {
      const tolerance = ROUND * (h[axis] + r + Math.abs(p[axis]))
      if (d2 > (r + tolerance) * (r + tolerance)) return false
    }
    if (d2 > 0) {
      const d = Math.sqrt(d2)
      this.depth = Math.max(0, r - d)
      for (let k = 0; k < 4; k++) n[k] /= d
    } else {
      this.depth = r + gap
      if (h[0] === 0) {
        const speed = Math.hypot(v[0], v[1], v[2], v[3])
        for (let k = 0; k < 4; k++) n[k] = speed > 0 ? -v[k] / speed : (k === 0 ? 1 : 0)
      } else {
        const sign = p[axis] === 0 ? (v[axis] > 0 ? -1 : 1) : Math.sign(p[axis])
        this.axisNormal(axis, sign)
      }
    }
    return true
  }

  // Clip to the expanded slabs first. Rounded corners require a further
  // exact test. A ray crossing the original 8 faces has at most 9 intervals
  // on which its squared distance to the box is a single quadratic.
  cast(limit) {
    if (this.overlap()) return 0
    const { p, v, h, r, n, breakpoints } = this
    this.depth = 0
    let start = 0, end = limit, axis = -1, sign = 1
    for (let k = 0; k < 4; k++) {
      const size = h[k] + r
      if (v[k] === 0) {
        if (Math.abs(p[k]) > size) return MISS
        continue
      }
      const side = v[k] > 0 ? -1 : 1
      const enter = (side * size - p[k]) / v[k]
      const leave = (-side * size - p[k]) / v[k]
      if (enter > start) { start = enter; axis = k; sign = side }
      if (leave < end) end = leave
      if (end < 0 || start > end + ROUND * Math.max(start, end)) return MISS
    }
    if (start > end) start = end
    if (!r) {
      if (axis < 0) return MISS
      this.axisNormal(axis, sign)
      return start
    }
    if (end === MISS) return MISS
    let length = 0
    if (h[0] !== 0) {
      for (let k = 0; k < 4; k++) {
        if (!v[k]) continue
        for (let s = -1; s <= 1; s += 2) {
          const t = (s * h[k] - p[k]) / v[k]
          if (t <= start || t >= end) continue
          let i = length++
          while (i && breakpoints[i - 1] > t) { breakpoints[i] = breakpoints[i - 1]; i-- }
          breakpoints[i] = t
        }
      }
    }
    breakpoints[length++] = end
    for (let i = 0; i < length; i++) {
      const stop = breakpoints[i]
      const mid = start + 0.5 * (stop - start)
      let a = 0, b = 0, c = -r * r
      for (let k = 0; k < 4; k++) {
        const x = p[k] + mid * v[k]
        if (Math.abs(x) <= h[k] && h[k] !== 0) continue
        const d = p[k] + start * v[k] - (x < 0 ? -h[k] : h[k])
        a += v[k] * v[k]
        b += d * v[k]
        c += d * d
      }
      let t = MISS
      if (c <= ROUND * r * r) t = start
      else if (b < 0) {
        const disc = b * b - a * c
        if (Math.abs(disc) <= ROUND * b * b) t = start - b / a
        else if (disc > 0) t = start + c / (Math.sqrt(disc) - b)
      }
      if (t <= stop + ROUND * Math.max(stop, 1e-12)) {
        t = Math.min(t, stop)
        let d2 = 0
        for (let k = 0; k < 4; k++) {
          const x = p[k] + t * v[k]
          n[k] = x - Math.min(h[k], Math.max(-h[k], x))
          d2 += n[k] * n[k]
        }
        if (d2 > 0) {
          const d = Math.sqrt(d2)
          for (let k = 0; k < 4; k++) n[k] /= d
          return t
        }
      }
      start = stop
    }
    return MISS
  }
}
