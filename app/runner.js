import { World4 } from '../engine/physics.js'

// Authored gate centres [x, y, w]. A crystal trail marks one full-clear route.
// Gates 1–3 teach lateral motion before the first required phase change.
const ROUTE = [
  [0, 0, 0], [1.65, 0.25, 0], [-0.55, 0.94, 0], [-1.25, 0.18, 1],
  [0.55, -0.76, 1], [1.94, -0.36, 0], [0.34, 0.68, -1], [-1.49, 0.42, -1],
  [-1.33, -0.91, 0], [0.55, -0.52, 1], [1.85, 0.52, 1], [0.03, 1.1, 0],
  [-1.9, 0.02, -1], [-0.41, -1.04, 0], [1.71, -0.12, 1], [0.85, 0.91, -1],
  [-1.55, 0.48, 0], [-1.95, -0.92, 1], [0.3, -0.65, -1], [0, 0, 0],
]
const HZ = 120
const DT = 1 / HZ
const SECONDS = 54
const FIRST_SPEED = 5.3
const LAST_SPEED = 7.7
const PHASE_SPEED = 6
const XY_SPEED = 4.6
const RESPONSE = 1 - Math.exp(-22 * DT)
const PLAYER = 1
const SCENERY = 2
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const axis = v => Number.isFinite(v) ? clamp(v, -1, 1) : 0

/**
 * Render-independent phase runner. All public positions are absolute XYZW.
 * update(seconds, {x, y, shift}) takes horizontal/vertical axes and a single
 * phase-change edge (-1 or 1), not a latched key. Skip update while paused.
 */
export class Runner4 {
  constructor() {
    this.halfWidth = 3.6
    this.halfHeight = 2.25
    this.length = 0.5 * (FIRST_SPEED + LAST_SPEED) * SECONDS
    this.duration = SECONDS
    this.maxHp = 5
    this.world = new World4({ fixedDt: DT })
    this.gates = []
    this.crystals = []
    this.obstacles = []
    this.events = []
    this.reset()
  }

  get elapsed() { return this._ticks / HZ }
  get distance() { return -this.player.position[2] }
  get progress() { return this.distance / this.length }
  get nextGate() { return this.gates[this._gate] ?? null }
  get score() {
    return Math.floor(this.distance * 10) + 100 * this.collected + (this.state === 'won' ? this.hp * 250 : 0)
  }

  reset() {
    this.state = 'ready'
    this._ticks = 0
    this._remainder = 0
    this._gate = 0
    this.layer = 0
    this.speed = FIRST_SPEED
    this.hp = this.maxHp
    this.collected = 0
    this.invulnerable = 0
    this.events.length = this.gates.length = this.crystals.length = this.obstacles.length = 0
    this.world.clear()
    this.player = this.world.add({
      radius: 0.22, group: PLAYER, mask: SCENERY, userData: { kind: 'player' },
    })
    for (let index = 0; index < ROUTE.length; index++) {
      const [x, y, layer] = ROUTE[index]
      const z = -16 - 17 * index
      const difficulty = index / (ROUTE.length - 1)
      const halfWidth = 1.63 - 0.62 * difficulty
      const halfHeight = 1.28 - 0.42 * difficulty
      const gate = { index, x, y, z, layer, halfWidth, halfHeight }
      this.gates.push(gate)
      for (let plane = -1; plane <= 1; plane++) {
        if (plane === layer || index < 3) {
          this._opening(gate, plane, x, y)
        } else if ((index % 4 === 0) && plane === 0) {
          // A second route is safe, but bypasses the main crystal trail.
          this._opening(gate, plane, x > 0 ? -1.6 : 1.6, -y)
        } else {
          this._box(gate, 'wall', plane, 0, 0, z, this.halfWidth, this.halfHeight, 0.14)
        }
      }
      if (index >= 4) {
        const side = x > 0 ? -1 : 1
        const tall = index % 2 === 0
        this._box(gate, 'block', layer, 1.85 * side, 0, z + 4.5,
          tall ? 0.44 : 0.78, tall ? 1.55 : 0.58, 0.42)
      }
      for (const lead of [index ? 5.5 : 10, 0]) {
        this.crystals.push(this.world.add({
          position: [x, y, z + lead, layer], radius: 0.38, sensor: true, mass: 0,
          group: SCENERY, mask: PLAYER, userData: { kind: 'crystal', gate: index },
        }))
      }
    }
    return this
  }

  _opening(gate, layer, x, y) {
    const { z, halfWidth: w, halfHeight: h } = gate
    const l = x - w, r = x + w, b = y - h, t = y + h
    const W = this.halfWidth, H = this.halfHeight
    this._box(gate, 'wall', layer, (l - W) / 2, 0, z, (l + W) / 2, H, 0.14)
    this._box(gate, 'wall', layer, (W + r) / 2, 0, z, (W - r) / 2, H, 0.14)
    this._box(gate, 'wall', layer, x, (b - H) / 2, z, w, (b + H) / 2, 0.14)
    this._box(gate, 'wall', layer, x, (H + t) / 2, z, w, (H - t) / 2, 0.14)
  }

  _box(gate, kind, layer, x, y, z, hx, hy, hz) {
    // Adjacent W slabs leave a gap narrower than the ship's diameter.
    // A player cannot slip through a sealed wall by staying between layers.
    this.obstacles.push(this.world.add({
      shape: 'box', halfExtents: [hx, hy, hz, 0.34], position: [x, y, z, layer],
      mass: 0, sensor: true, group: SCENERY, mask: PLAYER,
      userData: { kind, gate: gate.index },
    }))
  }

  start() {
    if (this.state !== 'ready') this.reset()
    this.state = 'running'
    return this
  }

  _emit(type, body = this.player) {
    this.events.push({ type, position: body.position.slice() })
  }

  update(dt, input = {}) {
    if (!(Number.isFinite(dt) && dt >= 0)) throw new RangeError('Expected elapsed seconds')
    this.events.length = 0
    if (this.state !== 'running') return this.events
    const x = axis(input.x), y = axis(input.y)
    const speed = XY_SPEED / Math.max(1, Math.hypot(x, y))
    const layer = clamp(this.layer + Math.sign(axis(input.shift)), -1, 1)
    if (layer !== this.layer) {
      this.layer = layer
      this._emit('shift')
    }
    // Accumulate in ticks. A slow display can never skip a thin wall.
    this._remainder += Math.min(SECONDS, dt) * HZ
    const count = Math.floor(this._remainder + 1e-9)
    this._remainder = Math.max(0, this._remainder - count)
    for (let i = 0; i < count && this.state === 'running'; i++) {
      this._tick(x * speed, y * speed)
    }
    return this.events
  }

  _tick(vx, vy) {
    const { position: p, velocity: v, radius } = this.player
    const limitX = this.halfWidth - radius, limitY = this.halfHeight - radius
    v[0] += RESPONSE * (vx - v[0])
    v[1] += RESPONSE * (vy - v[1])
    v[0] = clamp(v[0], (-limitX - p[0]) * HZ, (limitX - p[0]) * HZ)
    v[1] = clamp(v[1], (-limitY - p[1]) * HZ, (limitY - p[1]) * HZ)
    this.speed = FIRST_SPEED + (LAST_SPEED - FIRST_SPEED) * (this._ticks + 0.5) / (SECONDS * HZ)
    v[2] = -this.speed
    v[3] = clamp((this.layer - p[3]) * HZ, -PHASE_SPEED, PHASE_SPEED)
    this.world.step(DT)
    this._ticks++
    this.invulnerable = Math.max(0, this.invulnerable - DT)
    for (const contact of this.world.contacts) {
      const item = contact.a === this.player ? contact.b : contact.a
      if (item.userData.kind === 'crystal') {
        item.enabled = false
        this.collected++
        this._emit('pickup', item)
      } else if (this.invulnerable === 0) {
        this.hp--
        this.invulnerable = 1.4
        this._emit('hit')
        if (this.hp <= 0) {
          this.state = 'lost'
          this._emit('lost')
          return
        }
      }
    }
    if (this.nextGate && p[2] < this.nextGate.z - 0.4) this._gate++
    if (this._ticks === SECONDS * HZ) {
      p[2] = -this.length
      this.speed = LAST_SPEED
      this.state = 'won'
      this._emit('won')
    }
  }
}
