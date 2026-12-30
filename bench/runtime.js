import { performance } from 'node:perf_hooks'
import { GameLoop, Random, Scene } from '../engine/runtime.js'
import { Input } from '../engine/input.js'

const entities = 16384
const rng = new Random(77)
const scene = new Scene()
const input = new Input({ target: null, bindings: { up: 'KeyE', down: 'KeyQ' } })
let expected = 0
for (let i = 0; i < entities; i++) {
  const v = [rng.next(), rng.next(), rng.next(), rng.next()]
  const components = { p: [0, 0, 0, 0], v }
  if (i % 3 === 0) components.tag = 'pilot'
  if (i % 7 === 0) components.health = 100
  scene.create(components)
  expected += v[3]
}

const moving = scene.view('p', 'v')
let delta = 0
function integrate(id, p, v) {
  p[0] += v[0] * delta
  p[1] += v[1] * delta
  p[2] += v[2] * delta
  p[3] += v[3] * delta
}
scene.addSystem((world, dt, tick) => {
  input.set('KeyE', tick % 64 < 32).poll()
  delta = dt
  moving.each(integrate)
})
const loop = new GameLoop({ update: (dt, tick) => scene.update(dt, tick) })
loop.step(160)
const times = []
for (let sample = 0; sample < 60; sample++) {
  const start = performance.now()
  loop.step(20)
  times.push((performance.now() - start) / 20)
}
let actual = 0
moving.each((id, p) => { actual += p[3] })
if (!(Math.abs(actual - expected * loop.time) < 1e-6)) throw new Error('Bad integrated W checksum')
times.sort((a, b) => a - b)
const median = times[29]
console.log('Scene ' + entities + ' entities, four archetypes, 4D integration + input, 20-tick batches' +
  '  p50=' + median.toFixed(4) + ' ms/tick  p95=' + times[56].toFixed(4) + ' ms/tick' +
  '  ' + (entities / median / 1000).toFixed(1) + ' M updates/s')
loop.dispose()
scene.dispose()
input.dispose()
