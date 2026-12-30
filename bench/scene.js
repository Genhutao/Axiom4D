import { performance } from 'node:perf_hooks'
import { Stage4 } from '../engine/scene.js'
import { Renderer4 } from '../engine/renderer.js'
import { Random } from '../engine/runtime.js'

const rng = new Random(404)
const stage = new Stage4({ camera: { yaw: -0.25, pitch: 0.4, zoom: 0.38 } })
const shapes = ['tesseract', 'crossPolytope4', 'simplex4', 'cell24']
for (let i = 0; i < 64; i++) {
  stage.add({
    id: 'p' + i, mesh: shapes[i % 4], scale: 0.2,
    position: Array.from({ length: 4 }, () => rng.range(-2, 2)),
    spin: Array.from({ length: 6 }, () => rng.range(-1, 1)),
    body: { velocity: Array.from({ length: 4 }, () => rng.range(-1, 1)), restitution: 1 },
  })
}
for (let i = 0; i < 4; i++) {
  for (const sign of [-1, 1]) {
    const halfExtents = [3, 3, 3, 3], position = [0, 0, 0, 0]
    position[i] = 2.6 * sign
    halfExtents[i] = 0.1
    stage.add({ id: 'wall' + i + '/' + sign, mesh: 'box4', halfExtents, position,
      visible: false, body: { mass: 0, friction: 0, restitution: 1 } })
  }
}
// Include projection, clipping and primitive assembly, excluding driver and GPU.
let checksum = 0
function count(x, y) { checksum += x + y }
const backend = { name: 'count', calls: 0, begin() {}, flush() {}, dispose() {},
  triangle: count, line: count }
const renderer = new Renderer4({ width: 1280, height: 720 }, { backend })
function frame() {
  stage.step()
  stage.step()
  stage.render(renderer, stage.camera, 0.5)
}
for (let i = 0; i < 80; i++) frame()
const times = []
for (let i = 0; i < 120; i++) {
  const start = performance.now()
  frame()
  times.push(performance.now() - start)
}
const save = JSON.stringify(stage)
const clone = Stage4.fromJSON(save)
if (JSON.stringify(clone) !== save || !Number.isFinite(checksum) || !checksum || renderer.stats.meshes !== 64) {
  throw new Error('Invalid scene benchmark result')
}
times.sort((a, b) => a - b)
console.log('Stage4 64 dynamic + 8 walls, 2 x 120 Hz steps + CPU projection, 120 frames' +
  '  p50=' + times[59].toFixed(3) + ' ms/frame  p95=' + times[113].toFixed(3) + ' ms/frame' +
  '  saved=' + save.length + ' chars')
clone.dispose()
stage.dispose()
renderer.dispose()
