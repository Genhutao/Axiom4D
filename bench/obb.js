import { performance } from 'node:perf_hooks'
import { rotation4 } from '../engine/math.js'
import { OBB4 } from '../engine/obb.js'

function measure(name, count, work) {
  const samples = []
  let expected
  for (let batch = -16; batch < 60; batch++) {
    let checksum = 0
    const start = performance.now()
    for (let i = 0; i < count; i++) checksum += work(i)
    const elapsed = performance.now() - start
    if (!(checksum > 0 && Number.isFinite(checksum)) || (expected !== undefined && checksum !== expected)) {
      throw new Error('Unexpected OBB4 result in ' + name)
    }
    expected = checksum
    if (batch >= 0) samples.push(1000 * elapsed / count)
  }
  samples.sort((a, b) => a - b)
  console.log('OBB4 ' + name + ' (' + count + ' queries/batch)  p50=' + samples[29].toFixed(3) +
    ' us/query  p95=' + samples[56].toFixed(3) + ' us/query')
}

const a = new OBB4({ matrix: rotation4([0.42, -0.8, 0.15, 0.12, 0.55, -0.11]) })
const targets = Array.from({ length: 32 }, (_, i) => new OBB4({
  center: [0.1, 0.2, -0.25, 0.13], halfExtents: [0.55, 0.45, 0.75, 0.4],
  matrix: rotation4([0.1 + 0.05 * i, 0.8, -0.41, 0.2, -0.4, 0.07 * i]),
}))
const b = targets[1]
measure('overlap and minimum translation, fixed axes', 1024, i => {
  b.center[0] = 0.01 * (i % 43)
  return a.intersect(b).depth
})
measure('overlap and minimum translation, changing axes', 256, i => a.intersect(targets[i & 31]).depth)
const delta = [0, 0, 0, -8]
measure('linear box sweep', 1024, i => {
  b.center[0] = 0.01 * (i % 43)
  b.center[3] = 4
  return a.sweepBox(b, delta).fraction
})
measure('rounded sphere sweep', 512, i => {
  b.center[0] = 0.01 * (i % 43)
  return a.sweepSphere(b.center, 0.3, delta).fraction
})
