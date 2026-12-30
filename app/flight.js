import { Camera4 } from '../engine/camera.js'
import { mixColor } from '../engine/renderer.js'

const TAU = Math.PI * 2
const clamp = x => x > 1 ? 1 : x < 0 ? 0 : x
const CYAN = 0x46ffe0, VIOLET = 0xbb93ff, ROSE = 0xff446d, GOLD = 0xffc654

function rect(r, l, t, b, h, color, alpha, lower = color) {
  r.triangle(l, t, b, t, b, h, color, alpha, color, lower)
  r.triangle(l, t, b, h, l, h, color, alpha, lower, lower)
}

function frame(r, l, t, b, h, color, opacity, width, glow = 0) {
  r.stroke(l, t, b, t, color, opacity, width, glow)
  r.stroke(l, h, b, h, color, opacity, width, glow)
  r.stroke(l, t, l, h, color, opacity, width, glow)
  r.stroke(b, t, b, h, color, opacity, width, glow)
}

// The octagonal hull surrounds the rectangular collision volume. A moving
// field of transverse ribs and inset lamps gives a physical speed reference.
const HULL = [
  [-3.27, -3.48], [3.27, -3.48], [4.15, -2.38], [4.15, 1.86],
  [3.27, 2.78], [-3.27, 2.78], [-4.15, 1.86], [-4.15, -1.86],
]

function tunnel(view, r, game) {
  const { cx, cy, ex, ey, unit, accent } = view
  const far = view.scale(340), near = view.scale(-11.2)
  const pulse = game.distance
  const front = mixColor(0x565bef, accent, .65)
  r.dot(cx, cy, far * 3.5, 0x766aff, .19, far * 8)
  for (let i = 0; i < 8; i++) {
    const a = HULL[i], b = HULL[(i + 1) % 8]
    const ax = a[0] - ex, ay = a[1] + ey, bx = b[0] - ex, by = b[1] + ey
    const color = i & 1 ? 0x251a54 : i === 4 ? 0x101832 : 0x070d1d
    const shade = i & 1 ? 0x302958 : i === 4 ? 0x1d2857 : 0x111733
    r.triangle(cx + far * ax, cy + far * ay, cx + near * ax, cy + near * ay,
      cx + near * bx, cy + near * by, shade, .71, color, color)
    r.triangle(cx + far * ax, cy + far * ay, cx + far * bx, cy + far * by,
      cx + near * bx, cy + near * by, shade, .71, shade, color)
    const count = (i & 1) ? 2 : (i === 0 || i === 4) ? 12 : 6
    for (let j = 0; j < count; j++) {
      const x = ax + (bx - ax) * j / count, y = ay + (by - ay) * j / count
      const bright = j === 0 && (i === 0 || i === 1 || i === 4 || i === 5)
      r.stroke(cx + far * x, cy + far * y, cx + near * x, cy + near * y,
        0x4a457f, bright ? .84 : j === 0 ? .6 : .32, bright ? 1.55 : .86,
        bright ? 5 : 0, bright ? accent : 0x797fee)
    }
  }
  r.dot(cx, cy, far * 1.2, accent, .24, far * 6)
  r.stroke(cx - far * 5, cy, cx + far * 5, cy, 0x8e9dff, .31, 1.2, 8)
  r.dot(cx, cy, unit * 2.5, 0xe5f5ff, .87, unit * 12)
  const pitch = 3.8, phase = pulse % pitch
  for (let i = 19; i >= -2; i--) {
    const d = i * pitch - phase
    if (d < -9.3) continue
    const s = view.scale(d), back = view.scale(d + .49)
    const intensity = clamp(1 - d / 78)
    const accentRib = (i + Math.floor(pulse / pitch)) % 3 === 0
    for (let j = 0; j < 8; j++) {
      const a = HULL[j], b = HULL[(j + 1) % 8]
      const ax = a[0] - ex, ay = a[1] + ey, bx = b[0] - ex, by = b[1] + ey
      const x = cx + ax * s, y = cy + ay * s
      r.stroke(x, y, cx + bx * s, cy + by * s, j & 1 ? 0xa88aff : 0x747ae6,
        intensity * (accentRib ? .53 : .27), accentRib ? 1.2 : .85)
      if (j & 1) {
        const mx = cx + s * (ax + bx) * .5, my = cy + s * (ay + by) * .5
        const dx = j === 3 || j === 7 ? bx : ax, dy = j === 3 || j === 7 ? by : ay
        r.stroke(cx + dx * s, cy + dy * s, mx, my, j === 3 || j === 5 ? accent : VIOLET, intensity * .88,
          Math.max(1, .03 * s), accentRib ? 9 : 3)
        if (d < 26) r.stroke(cx + dx * s, cy + dy * s, cx + dx * back, cy + dy * back, 0xe6f7ff, intensity, 1.5)
      }
    }
    if (d > 27) continue
    const lamp = view.scale(d + 1.65)
    for (let sign = -1; sign <= 1; sign += 2) {
      const x = sign * 4.12 - ex, y = ey + .59
      const left = sign * 2.68 - ex, bottom = ey + 2.76
      const mid = ey - .94
      r.stroke(cx + x * s, cy + mid * s, cx + x * lamp, cy + mid * lamp,
        0x8394ff, intensity * .43, Math.max(1, s * .017))
      if (d < 10) {
        for (let k = 0; k < 3; k++) {
          const start = view.scale(d + .13 * k), end = view.scale(d + .13 * k + .17)
          r.stroke(cx + x * start, cy + (mid - .04) * start, cx + x * end, cy + (mid - .22) * end,
            0xa87cfb, intensity * .7, Math.max(1, s * .011), 2)
        }
      }
      r.stroke(cx + x * s, cy + y * s, cx + x * lamp, cy + y * lamp,
        accentRib ? CYAN : front, intensity * .87, Math.max(1, s * .044), 10)
      r.stroke(cx + x * s, cy + (y - .09) * s, cx + x * lamp, cy + (y - .09) * lamp,
        0x6882f5, intensity * .7, Math.max(1, s * .014))
      r.stroke(cx + left * s, cy + bottom * s, cx + left * lamp, cy + bottom * lamp,
        accent, intensity * .72, Math.max(1.3, s * .019), 6)
      r.stroke(cx + (left + .26 * sign) * s, cy + bottom * s,
        cx + (left + .26 * sign) * back, cy + bottom * back, 0xb2caff, intensity * .61, 1.15)
    }
  }

  // A deterministic star field lives outside the playable lane.
  for (let i = 0; i < view.dust.length; i += 3) {
    const d = (view.dust[i + 2] + 56 - (pulse % 56)) % 56 - 8
    const x = view.dust[i] - ex, y = view.dust[i + 1] + ey
    const s = view.scale(d), tail = view.scale(d + (game.state === 'running' ? .85 : .22))
    const opacity = clamp(1 - d / 46) * .7
    r.stroke(cx + s * x, cy + s * y, cx + tail * x, cy + tail * y, 0xbfcfff, opacity,
      unit * (i % 2 ? 1.15 : .72), 1, accent)
  }
}

// Real collision slabs are rendered in their XY footprint. Diagonal hatching
// is clipped to the panel so a narrow opening stays transparent.
function panel(view, r, body, depth, alpha, block) {
  const p = body.position, h = body.halfExtents
  const s = view.scale(depth - h[2]), rear = view.scale(depth + h[2])
  const x = p[0] - view.ex, y = view.ey - p[1]
  const l = view.cx + (x - h[0]) * s, b = view.cx + (x + h[0]) * s
  const t = view.cy + (y - h[1]) * s, bottom = view.cy + (y + h[1]) * s
  const u = view.unit
  if ((b < 0 || l > r.width || t > r.height || bottom < 0) && !block) return
  if (block) {
    const dl = view.cx + (x - h[0]) * rear, dt = view.cy + (y - h[1]) * rear
    const db = view.cx + (x + h[0]) * rear, dh = view.cy + (y + h[1]) * rear
    rect(r, dl, dt, db, dh, 0x9a234e, alpha * .75)
    frame(r, dl, dt, db, dh, 0xe1357d, alpha * .8, 1.2)
    r.stroke(dl, dt, l, t, ROSE, alpha, 1.3)
    r.stroke(db, dt, b, t, ROSE, alpha, 1.3)
    r.stroke(dl, dh, l, bottom, ROSE, alpha, 1.3)
    r.stroke(db, dh, b, bottom, ROSE, alpha, 1.3)
  }
  rect(r, l, t, b, bottom, block ? 0xb82659 : 0x612046, alpha * .83, block ? 0x701944 : 0x31102d)
  frame(r, l, t, b, bottom, ROSE, alpha * .84, u * 1.35, alpha > .45 ? 6 : 0)
  if (alpha < .22) return
  const w = b - l, height = bottom - t, spacing = Math.max(9, s * .32)
  for (let pos = spacing; pos < w + height; pos += spacing) {
    const dx = Math.max(0, pos - height), dy = Math.min(pos, height)
    const ex = Math.min(w, pos), ey = Math.max(0, pos - w)
    r.stroke(l + dx, t + dy, l + ex, t + ey, 0xff486f, alpha * .23, Math.min(2, spacing * .09))
  }
  const bevel = Math.min(s * .08, w * .13, height * .13)
  if (bevel > 2) frame(r, l + bevel, t + bevel, b - bevel, bottom - bevel, 0xea4467, alpha * .32, .9)
  if (block || w > s * 6) {
    const size = Math.min(.2 * s, w * .27, height * .27), mx = (l + b) / 2, my = (t + bottom) / 2
    r.stroke(mx - size, my - size, mx + size, my + size, 0xff8d9b, alpha, 2.6 * u, 9)
    r.stroke(mx - size, my + size, mx + size, my - size, 0xff8d9b, alpha, 2.6 * u, 9)
  }
}

function portal(view, r, x, y, w, h, depth, alpha, offLayer, direction) {
  const s = view.scale(depth - .14), u = view.unit
  const px = view.cx + (x - view.ex) * s, py = view.cy + (view.ey - y) * s
  const hw = w * s, hh = h * s
  const color = offLayer ? VIOLET : CYAN
  const length = Math.min(hw, hh) * .31
  if (!offLayer) {
    frame(r, px - hw, py - hh, px + hw, py + hh, 0x031f31, alpha, 5.8 * u)
    frame(r, px - hw, py - hh, px + hw, py + hh, color, alpha, 2 * u, alpha > .45 ? 12 : 0)
  }
  if (alpha < .35) return
  for (let i = -1; i <= 1; i += 2) {
    for (let j = -1; j <= 1; j += 2) {
      const a = px + i * hw, b = py + j * hh
      r.stroke(a, b, a - i * length, b, color, alpha, 4 * u, 10)
      r.stroke(a, b, a, b - j * length, color, alpha, 4 * u, 10)
      r.dot(a, b, 2.6 * u, offLayer ? 0xeacfff : 0xffffff, alpha, 7)
    }
    if (offLayer) {
      const sign = Math.sign(direction)
      const a = px + i * .56 * hw, size = Math.min(11 * u, .13 * hh)
      for (let k = 0; k < Math.abs(direction); k++) {
        const ix = a + k * sign * size * 1.14
        r.stroke(ix - sign * size * .65, py - size, ix, py, VIOLET, alpha, 2.4 * u, 5)
        r.stroke(ix - sign * size * .65, py + size, ix, py, VIOLET, alpha, 2.4 * u, 5)
      }
    } else {
      const a = px + i * (hw + .15 * s)
      r.stroke(a, py - .29 * hh, a, py + .29 * hh, CYAN, alpha * .93, 2.8 * u, 7)
      r.stroke(px - .16 * hw, py + i * hh, px + .16 * hw, py + i * hh, 0xffffff, alpha, 2 * u, 8)
    }
  }
}

function crystal(view, r, p, depth, onLayer, alpha, index) {
  if (depth < -.6) return
  const s = view.scale(depth)
  const x = view.cx + (p[0] - view.ex) * s, y = view.cy + (view.ey - p[1]) * s
  const a = view.time * 2.1 + index * 1.8
  const size = s * .245
  alpha *= clamp(1 + depth / .6)
  if (!onLayer) {
    for (let sign = -1; sign <= 1; sign += 2) {
      r.stroke(x, y - size, x + sign * size * .66, y, VIOLET, alpha * .78, 1.4)
      r.stroke(x, y + size, x + sign * size * .66, y, VIOLET, alpha * .78, 1.4)
    }
    return
  }
  r.dot(x, y, size * .79, 0xff990c, alpha * .48, size * 2.3)
  const u = size * (.57 + Math.abs(Math.sin(a)) * .19), tip = Math.sin(a * 2) * u * .49
  r.triangle(x, y - size, x - u, y, x + tip, y + .12 * size, 0xffffd4, alpha, 0xffb836, 0xffec8e)
  r.triangle(x, y - size, x + u, y, x + tip, y + .12 * size, 0xffc345, alpha, 0xff920e, 0xffbf20)
  r.triangle(x, y + size, x - u, y, x + tip, y + .12 * size, 0xffaf12, alpha, 0xf67b15, GOLD)
  r.triangle(x, y + size, x + u, y, x + tip, y + .12 * size, 0xffc442, alpha, GOLD, 0xffffc5)
  for (let sign = -1; sign <= 1; sign += 2) {
    r.stroke(x, y - size, x + sign * u, y, 0xffffbb, alpha, 1.1, 4)
    r.stroke(x, y + size, x + sign * u, y, GOLD, alpha, 1.1, 4)
  }
  const sparkle = .45 + .4 * Math.sin(a * 3)
  r.stroke(x - size * 1.2, y, x + size * 1.2, y, 0xffffcf, alpha * sparkle, 1, 4)
  r.dot(x + tip, y, 1.5 * view.unit, 0xffffff, alpha, 6)
}

// A reticle lies exactly on the next obstacle plane, not on the ship's
// billboard. It is the future XY footprint if the pilot releases the stick.
function aim(view, r, game, gate, opening, depth) {
  if (depth < .1) return
  const p = game.player.position, radius = game.player.radius
  const s = view.scale(depth - .14), u = view.unit
  const x = view.cx + (p[0] - view.ex) * s, y = view.cy + (view.ey - p[1]) * s
  const inside = opening && Math.abs(p[0] - opening[0]) + radius <= gate.halfWidth &&
    Math.abs(p[1] - opening[1]) + radius <= gate.halfHeight
  const color = inside ? CYAN : opening ? 0xffc1ce : VIOLET
  const size = Math.max(5 * u, s * radius)
  const alpha = clamp((depth - .1) / 2.6)
  const dist = Math.hypot(view.sx - x, view.sy - y)
  for (let i = size + 7; i < dist - .44 * view.base; i += u * 9) {
    const t = i / dist
    r.dot(x + (view.sx - x) * t, y + (view.sy - y) * t, u, color, alpha * .53)
  }
  for (let i = 0; i < 20; i++) {
    if (i % 5 === 2) continue
    const a = TAU * (i - 2.5) / 20, b = a + TAU / 20
    r.stroke(x + Math.cos(a) * size, y + Math.sin(a) * size,
      x + Math.cos(b) * size, y + Math.sin(b) * size, color, alpha * .93, u * 1.15)
  }
  for (let j = -1; j <= 1; j += 2) {
    r.stroke(x + j * (size + 3 * u), y, x + j * (size + 8 * u), y, color, alpha, 1.6 * u, 5)
    r.stroke(x, y + j * (size + 3 * u), x, y + j * (size + 8 * u), color, alpha, 1.6 * u, 5)
  }
}

function gates(view, r, game) {
  const p = game.player.position
  const next = game.nextGate
  if (!next) {
    const distance = game.length - game.distance
    for (let i = 4; i >= 0; i--) {
      const s = view.scale(distance + i * 1.7)
      const x = view.cx - view.ex * s, y = view.cy + view.ey * s
      frame(r, x - game.halfWidth * s, y - game.halfHeight * s, x + game.halfWidth * s,
        y + game.halfHeight * s, i % 2 ? VIOLET : CYAN, .81 - i * .11, view.unit * 3, 14)
    }
    return
  }
  for (let i = Math.min(game.gates.length - 1, next.index + 1); i >= next.index; i--) {
    const gate = game.gates[i], current = gate === next
    const depth = p[2] - gate.z
    const alpha = clamp(1 + depth * 2.5) * (current ? 1 : .34 * clamp((37 - depth) / 16))
    let opening = null, blocked = false
    for (const body of game.obstacles) {
      if (body.userData.gate !== i || body.userData.kind !== 'wall' || !body.enabled) continue
      const deltaW = Math.abs(p[3] - body.position[3])
      if (deltaW > body.halfExtents[3] + game.player.radius) continue
      panel(view, r, body, depth, alpha * (deltaW < .43 ? 1 : .68), false)
      // Horizontal sill panels encode the actual window, including an
      // alternate route in W=0. A sealed layer has no sill.
      if (body.halfExtents[0] === game.halfWidth) blocked = true
      if (body.position[1] < 0 && body.halfExtents[1] < game.halfHeight) {
        const x = body.position[0], y = body.position[1] + body.halfExtents[1] + gate.halfHeight
        if (opening && (opening[0] !== x || opening[1] !== y)) blocked = true
        opening = [x, y]
      }
    }
    if (blocked) opening = null
    if (opening) portal(view, r, opening[0], opening[1], gate.halfWidth, gate.halfHeight, depth, alpha, false, 0)
    if (current && !opening) portal(view, r, gate.x, gate.y, gate.halfWidth, gate.halfHeight, depth, alpha, true, gate.layer - Math.round(p[3]))
    if (current) aim(view, r, game, gate, opening, depth)
    for (const body of game.obstacles) {
      if (body.userData.gate !== i || body.userData.kind !== 'block' || !body.enabled) continue
      const d = p[2] - body.position[2]
      if (d < -.66 || Math.abs(p[3] - body.position[3]) > body.halfExtents[3] + game.player.radius) continue
      panel(view, r, body, d, alpha * clamp(1 + d / .66), true)
    }
    for (let j = i * 2 + 1; j >= i * 2; j--) {
      const c = game.crystals[j]
      if (!c?.enabled) continue
      const d = p[2] - c.position[2]
      crystal(view, r, c.position, d, Math.abs(p[3] - c.position[3]) <= game.player.radius + c.radius,
        alpha, j)
    }
  }
}

// One half of the scout in model space. +Z points toward the engine nozzles.
// Mirror the other half, bank and pitch the complete hull, then project.
const SCOUT = [
  [0, .04, -1.88], [0, .26, -.92], [0, .40, -.18], [0, .24, .58],
  [0, .09, .94], [.19, .11, -.65], [.24, .15, .23], [.24, -.05, .78],
  [.49, .035, -.11], [.71, .08, .34], [1.27, .20, 1.02], [.83, .04, .89],
  [.53, -.08, .71], [.43, .21, .31], [.57, .12, .77], [.42, -.035, .91],
  [.29, .14, .77], [.64, .51, .78], [.40, .075, 1.82], [.42, -.035, 3.1],
  [.63, .14, .22], [.18, .18, -.13], [0, .29, .12], [.88, .16, .52],
]

function scout(view, r, game) {
  const p = game.player.position, v = game.player.velocity, u = view.unit
  const roll = -.071 * v[0], pitch = .42 + .032 * v[1], yaw = -.041 * v[0]
  const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const scale = Math.max(.275, 13 / view.base), points = view.ship
  const power = .97 + .07 * Math.sin(view.time * 31) + .04 * Math.cos(view.time * 13)
  const shield = game.invulnerable > 0
  const energy = shield ? 0xff7196 : Math.abs(v[3]) > 0 ? 0xdf94ff : 0x46eaff
  const alpha = shield ? .79 + .2 * Math.sin(view.time * 18) : 1
  const tri = (a, b, c, color, other = color, opacity = alpha) =>
    r.triangle(points[a * 2], points[a * 2 + 1], points[b * 2], points[b * 2 + 1],
      points[c * 2], points[c * 2 + 1], color, opacity, other, other)
  const edge = (a, b, color, width, glow = 0, opacity = alpha) =>
    r.stroke(points[a * 2], points[a * 2 + 1], points[b * 2], points[b * 2 + 1],
      color, opacity, width * u, glow * u)
  for (let side = 0; side < 2; side++) {
    const sign = (v[0] < 0) === (side === 0) ? 1 : -1
    for (let i = 0; i < SCOUT.length; i++) {
      const q = SCOUT[i]
      const x = q[0] * sign, y = q[1], z = q[2] * (i === 19 ? power : 1)
      const pitched = y * cp - z * sp, back = y * sp + z * cp
      const horizontal = x * cy + back * sy, d = x * sy - back * cy
      const dx = horizontal * cr - pitched * sr, dy = pitched * cr + horizontal * sr
      const s = view.scale(d * scale)
      points[2 * i] = view.cx + (p[0] - view.ex + dx * scale) * s
      points[2 * i + 1] = view.cy + (view.ey - p[1] - dy * scale) * s
    }
    // Twin ion exhausts, articulated control surfaces, canopy and edge lights.
    tri(14, 16, 19, 0xc6faff, 0x6650ff, .44)
    edge(15, 19, 0x655dff, 3.6, 14, .7)
    tri(14, 16, 18, 0xeaffff, energy, .54)
    edge(15, 18, energy, 4.2, 12)
    edge(15, 18, 0xf4ffff, 1.35)
    tri(5, 10, 11, 0xe3edff, 0x7d98d5)
    tri(5, 11, 7, 0xabbfec, 0x273165)
    tri(9, 10, 11, 0x394389, 0x6241bb)
    tri(23, 10, 9, 0xa18cff, 0x693bcd)
    tri(5, 9, 20, 0x99ccff, 0xf4fdff)
    edge(5, 10, 0xccf0ff, 1.2, 2)
    edge(23, 10, energy, 1.55, 6)
    r.dot(points[20], points[21], u * 1.45, energy, alpha, 7)
    edge(10, 11, 0x886aff, 1.3, 3)
    tri(13, 8, 12, 0xb6cafe, 0x51629e)
    tri(13, 14, 12, 0x5f7ebb, 0x222853)
    tri(13, 16, 14, 0xf5fbff, 0x6577b3)
    tri(13, 17, 14, 0x8179e4, 0xc8d6ff)
    edge(17, 14, energy, 1.1, 4)
    tri(14, 15, 16, 0x132445, 0x304384)
    edge(14, 16, 0x7bfcff, 1.45, 5)
    r.dot(points[30], points[31], 2.7 * u, energy, alpha, 12 * u)
    r.dot(points[30], points[31], 1.3 * u, 0xfaffff, alpha, 4)
    tri(0, 5, 1, 0xffffff, 0xa5bce8)
    tri(1, 5, 6, 0xbed2ff, 0x7b8dcd)
    tri(2, 1, 6, 0xd5eaff, 0x8395c8)
    tri(6, 7, 5, 0x4b5a9a, 0x283163)
    tri(2, 6, 3, 0xb4d3ff, 0x8b8ec9)
    tri(3, 6, 4, 0x9aafe1, 0x454b99)
    tri(4, 6, 7, 0x5363a1, 0x171a47)
    tri(1, 21, 2, 0x0c152f, 0x144c7d)
    tri(2, 21, 22, 0x72e9ff, 0x255088)
    edge(0, 5, 0xe1ebff, 1.15, 2)
    edge(1, 21, 0x6aefff, 1.2, 3)
    edge(6, 7, 0x546eda, 1)
    edge(4, 7, 0x9784ff, 1.2, 4)
  }
}

function burst(view, r, start, color, radius) {
  const t = (view.time - start) / .61
  if (t < 0 || t > 1) return
  for (let i = 0; i < 24; i++) {
    const a = i * TAU / 24, length = radius * (1 + .23 * Math.sin(i * 7))
    const x = Math.cos(a) * length, y = Math.sin(a) * length
    const from = .19 + .87 * Math.sqrt(t), to = from + .12 * (1 - t)
    r.stroke(view.sx + x * from, view.sy + y * from, view.sx + x * to, view.sy + y * to,
      color, .94 * (1 - t), 1.6 * view.unit, 5)
  }
}

export class FlightView {
  constructor() {
    this.camera = new Camera4({ orthographic: true, distance3: 12.6 })
    this.ship = new Float64Array(SCOUT.length * 2)
    this.dust = new Float32Array(3 * 76)
    for (let i = 0; i < this.dust.length; i += 3) {
      const angle = 2.39996 * i, r = 1 + .137 * Math.sin(i * 73)
      this.dust[i] = 3.91 * Math.cos(angle) * r
      this.dust[i + 1] = 2.53 * Math.sin(angle) * r
      this.dust[i + 2] = i * 11.785 % 56
    }
    this.hit = this.pickup = this.shift = -1
  }

  scale(depth) {
    return this.base * this.camera.distance3 / (this.camera.distance3 + depth)
  }

  render(r, game, now) {
    const p = game.player.position, w = r.width, h = r.height
    this.time = game.state === 'ready' ? now * .001 : game.elapsed
    if (this.elapsed === undefined || game.elapsed === 0 || this.elapsed > game.elapsed) {
      this.hit = this.pickup = this.shift = -1
    } else {
      if (this.hp > game.hp) this.hit = this.time
      if (this.collected < game.collected) this.pickup = this.time
      if (this.layer !== game.layer) this.shift = this.time
    }
    this.elapsed = game.elapsed
    this.hp = game.hp
    this.collected = game.collected
    this.layer = game.layer
    this.accent = mixColor(0x658dff, p[3] > 0 ? 0xcc76ff : CYAN, Math.abs(p[3]))
    this.base = Math.min(w * .143, h * .177)
    this.unit = Math.max(.72, Math.min(this.base / 118, 1.6))
    const offset = this.base * 2.14
    this.cx = w / 2
    this.cy = h * .608 - offset
    this.ex = p[0] * .39
    this.ey = p[1] * .40 + offset / this.base
    this.sx = this.cx + this.base * (p[0] - this.ex)
    this.sy = this.cy + this.base * (this.ey - p[1])
    const camera = this.camera
    camera.zoom = 4 * this.base / Math.min(w, h)
    camera.offsetY = this.cy - h / 2
    camera.position.set([this.ex, this.ey, p[2], p[3]])
    r.begin(camera)
    tunnel(this, r, game)
    gates(this, r, game)
    burst(this, r, this.hit, ROSE, this.base * 1.36)
    burst(this, r, this.pickup, GOLD, this.base * .8)
    burst(this, r, this.shift, VIOLET, this.base * 1.18)
    scout(this, r, game)
    return r.end()
  }
}
