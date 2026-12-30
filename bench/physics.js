import { performance } from 'node:perf_hooks'
import { World4 } from '../engine/physics.js'

// Deterministic seed, real 4D bounds, mixed geometry. Keep headline timing
// independent of warm-up, scene allocation, output and validation.
function populate(count, span) {
  const world = new World4()
  let seed = 0x51a6dc
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const vec = scale => Array.from({ length: 4 }, () => (random() - 0.5) * scale)
  for (let i = 0; i < count; i++) {
    const size = 0.25 + random() * 0.25
    world.add({
      position: vec(span), velocity: vec(3), restitution: 0.8,
      shape: i % 3 ? 'sphere' : 'box', radius: size, halfExtents: [size, size, size, size],
    })
  }
  for (let k = 0; k < 4; k++) {
    for (const sign of [-1, 1]) {
      const p = [0, 0, 0, 0], h = Array(4).fill(span)
      p[k] = sign * (0.5 * span + 0.5)
      h[k] = 0.5
      world.add({ shape: 'box', mass: 0, position: p, halfExtents: h, restitution: 0.8 })
    }
  }
  return world
}

function measure(label, world, work, samples = 120) {
  const times = []
  let candidates = 0, contacts = 0, overflows = 0
  for (let i = -40; i < samples; i++) {
    const start = performance.now()
    work(world, i)
    const ms = performance.now() - start
    if (i < 0) continue
    times.push(ms)
    candidates += world.stats.candidates
    contacts += world.stats.contacts
    overflows += world.stats.ccdOverflows
  }
  if (overflows) throw new Error('CCD event budget exceeded')
  if (world.bodies.some(b => !b.position.every(Number.isFinite) || !b.velocity.every(Number.isFinite))) {
    throw new Error('Invalid state after benchmark')
  }
  times.sort((a, b) => a - b)
  const p = q => times[Math.ceil(samples * q) - 1].toFixed(3)
  console.log(
    'World4 ' + label + ' (' + samples + ' samples)  p50=' + p(0.50) + ' ms  p95=' + p(0.95) + ' ms' +
    (world.stats.steps ? '  pairs=' + (candidates / samples).toFixed(1) + '  contacts=' + (contacts / samples).toFixed(1) : '')
  )
}

const step = world => world.step()
measure('1024 bodies + 8 walls, span 24, 120 Hz', populate(1024, 24), step)
measure('512 bodies + 8 walls, span 6, 120 Hz', populate(512, 6), step)
const ccd = new World4()
ccd.add({ radius: 0.04, velocity: [0, 0, 0, 1200], restitution: 1, ccd: true })
for (const t of [-4, 4]) ccd.add({ shape: 'box', mass: 0, position: [0, 0, 0, t], halfExtents: [1, 1, 1, 0.001] })
for (let i = 0; i < 32; i++) ccd.add({ radius: 0.01, mass: 0, position: [0, 0, 0, i / 4 - 3.875], sensor: true })
measure('1200 units/s between thin walls, 32 sensors', ccd, step)
// Each bullet crosses exactly the available 10-unit span per tick. A full
// bounce is expected for every lane, even with the per-body budget set to 1.
for (const staggered of [false, true]) {
  const world = new World4({ maxEvents: 1 })
  const count = 512
  for (const t of [-5.033, 5.033]) {
    world.add({ shape: 'box', halfExtents: [count, 1, 1, 0.003], mass: 0, position: [0, 0, 0, t], restitution: 1 })
  }
  for (let i = 0; i < count; i++) {
    world.add({ radius: 0.03, position: [i * 0.2, 0, 0, staggered ? i / count : 0],
      velocity: [0, 0, 0, 1200], restitution: 1 })
  }
  measure(count + ' bullets at 1200 units/s, ' + (staggered ? 'staggered' : 'simultaneous'), world, w => {
    w.step()
    if (w.stats.ccdImpacts !== count || w.stats.ccdBatches !== (staggered ? count : 1)) {
      throw new Error('Incomplete CCD volley')
    }
  })
}
const queryScene = populate(1024, 24)
const center = [0, 0, 0, 0]
const delta = [0, 0, 0, 30]
measure('8 sphere sweeps over 1032 bodies', queryScene, (world, i) => {
  for (let j = 0; j < 8; j++) {
    delta[0] = Math.cos((i + j) * 0.1) * 20
    delta[1] = Math.sin((i + j) * 0.1) * 20
    if (!world.sweepSphere(center, 0.3, delta)) throw new Error('Lost boundary hit')
  }
})
