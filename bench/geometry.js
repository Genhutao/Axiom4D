import { performance } from 'node:perf_hooks'
import { rotation4, transformPoints4 } from '../engine/math.js'
import { cell24, cell120, cell600, createSlicer4, tesseract } from '../engine/geometry.js'

// Report the distribution of batch means. Keep the input sequence identical
// across samples and consume results so failures also fail the benchmark.
function measure(name, iterations, operation, verticesPerStep = 0) {
  const samples = []
  let reference
  for (let batch = -12; batch < 60; batch++) {
    let checksum = 0
    const start = performance.now()
    for (let i = 0; i < iterations; i++) checksum += operation(i)
    const elapsed = performance.now() - start
    if (!Number.isFinite(checksum) || (reference !== undefined && reference !== checksum)) {
      throw new Error('Unstable geometry checksum for ' + name)
    }
    reference = checksum
    if (batch >= 0) samples.push(elapsed / iterations)
  }
  samples.sort((a, b) => a - b)
  const median = samples[29], p95 = samples[56]
  const throughput = verticesPerStep ? (verticesPerStep / median / 1000).toFixed(1) + ' M vertices/s'
    : (1000 / median).toFixed(0) + ' sections/s'
  console.log(name + ', batches of ' + iterations + '  p50=' + median.toFixed(5) +
    ' ms/op  p95=' + p95.toFixed(5) + ' ms/op  ' + throughput)
}

const count = 32768
const source = Float64Array.from({ length: count * 4 }, (_, i) => Math.sin(i * 0.113))
const target = new Float64Array(source.length)
const matrix = rotation4([0.718, -1.205, 0.761, 0.135, -0.411, 1.639])
const translation = new Float64Array([1, -3, 2, 5])
measure('4D transform + translation, ' + count + ' points (float64)', 12, i => {
  transformPoints4(source, matrix, translation, target)
  return target[i * 4 + 3]
}, count)

for (const [factory, iterations] of [[tesseract, 300], [cell24, 160], [cell120, 20], [cell600, 20]]) {
  const shape = factory()
  const slicer = createSlicer4(shape)
  const rotated = transformPoints4(shape.vertices, matrix)
  measure('W sweep, ' + factory.name + ' (' + shape.cells.length + ' cells)', iterations, i => {
    const section = slicer.slice(i * 1.2 / iterations - 0.6, rotated)
    const { vertices, edges, faces, triangles } = section
    if (section.dimension !== 3 || vertices.length / 3 - edges.length / 2 + faces.length !== 2) {
      throw new Error('Invalid section for ' + factory.name)
    }
    return triangles.length + vertices[0]
  })
}
