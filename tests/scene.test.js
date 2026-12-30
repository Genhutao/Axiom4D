import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Transform4, Stage4, validateStage4 } from '../engine/scene.js'
import { Renderer4 } from '../engine/renderer.js'
import { SolidRenderer4 } from '../engine/solid.js'
import { rotation4, transform4 } from '../engine/math.js'
import { GameLoop } from '../engine/runtime.js'

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' != ' + expected)
}

const rocket = {
  id: 'ship', mesh: 'crossPolytope4', scale: 0.2, color: 0x18aaff,
  position: [0, 0, 0, -1], spin: [0, 0, 1, 0, 0, 0],
  body: { velocity: [0, 0, 0, 4], restitution: 1, friction: 0, ccd: true },
}
const wall = {
  id: 'wall', mesh: 'box4', halfExtents: [3, 3, 3, 0.04], visible: false,
  position: [0, 0, 0, 1], body: { mass: 0 },
}
const sample = { camera: { yaw: 0.3, pitch: 0.6, view: rotation4([0.1, 0, 0, 0, 0, -0.4]) },
  objects: [rocket, wall] }

test('Transform4 recomposes rotation before drawing and interpolates unwrapped angles', () => {
  const t = new Transform4({ spin: [0, 0, 2 * Math.PI, 0, 0, 0] })
  const display = t.displayPosition
  t.snapshot()
  t.position[3] = 2
  t.advance(1).sample(0.25)
  assert.equal(t.displayPosition, display)
  close(display[3], 0.5)
  const rotated = transform4(t.matrix, [1, 0, 0, 0])
  close(rotated[0], 0)
  close(rotated[3], 1)
  close(Math.hypot(...rotated), 1)
  t.teleport([1, 2, 3, 4]).sample(0)
  assert.deepEqual([...display], [1, 2, 3, 4])
  assert.deepEqual(new Transform4(JSON.parse(JSON.stringify(t))).toJSON(), t.toJSON())
})

test('Stage4 connects ECS systems to translation, force, collisions and visual rotation', () => {
  const stage = new Stage4(sample)
  const ship = stage.get('ship'), fence = stage.get('wall')
  assert.equal(ship.transform.position, ship.body.position)
  assert.equal(ship.transform.previousPosition, ship.body.previousPosition)
  assert.equal(ship.body.radius, 0.2)
  assert.deepEqual([...fence.body.halfExtents], wall.halfExtents)
  assert.equal(stage.scene.get(ship.entity, 'transform'), ship.transform)
  assert.equal(stage.scene.get(fence.entity, 'body'), fence.body)
  assert.equal(stage.scene.get(fence.entity, 'material'), fence.material)
  const bodies = stage.scene.view('id', 'body')
  stage.scene.addSystem((_scene, dt, tick) => {
    assert.equal(dt, 1 / 120)
    if (tick === 0) bodies.each((entity, id, body) => {
      if (id === 'ship') body.applyForce([0, 12, 0, 0])
    })
  })
  let collision = false
  const loop = new GameLoop({ update(dt) {
    for (const c of stage.step(dt)) {
      collision = true
      assert.equal(c.a.userData, 'ship')
      assert.equal(c.b.userData, 'wall')
    }
  } })
  loop.step(120)
  assert.equal(collision, true)
  close(ship.body.velocity[1], 0.1)
  close(ship.body.velocity[3], -4)
  close(ship.transform.rotation[2], 1)
  assert.equal(stage.tick, 120)
  close(stage.time, 1)
  assert.deepEqual([...stage].map(item => item.id), ['ship', 'wall'])
})

test('Stage4 saves current/previous state, camera and pending forces, then continues deterministically', () => {
  const stage = new Stage4(sample)
  stage.add({ id: 'origin', mesh: 'tesseract', scale: 0.25, pointSize: 2 })
  for (let i = 0; i < 39; i++) stage.step()
  stage.get('ship').body.applyForce([0, 1, 0, 2])
  stage.camera.orbit(0.3, -0.5)
  const save = stage.toJSON()
  assert.deepEqual(save, validateStage4(save))
  const clone = Stage4.fromJSON(JSON.stringify(stage))
  assert.deepEqual(clone.toJSON(), save)
  assert.notEqual(clone.get('ship').body, stage.get('ship').body)
  assert.notEqual(clone.get('ship').geometry, stage.get('ship').geometry)
  for (let i = 0; i < 120; i++) {
    stage.step()
    clone.step()
  }
  assert.deepEqual(clone.toJSON(), stage.toJSON())
  assert.notDeepEqual(save, clone.toJSON())
  assert.equal(save.tick, 39)
  assert.deepEqual(save.objects[0].body.force, [0, 1, 0, 2])
})

test('Stage4 draw submits shared geometry, stable options, interpolated positions and materials', () => {
  const stage = new Stage4(sample)
  const ship = stage.get('ship')
  const shadow = stage.add({ id: 'shadow', mesh: ship.mesh, opacity: 0 })
  assert.equal(shadow.geometry, ship.geometry)
  ship.material.lineWidth = 3
  ship.transform.scale = 0.3
  stage.step(0.25)
  const calls = []
  const renderer = {
    begin(camera) { assert.equal(camera, stage.camera); calls.push('begin') },
    mesh(geometry, options) {
      assert.equal(geometry, ship.geometry)
      assert.equal(options.lineWidth, 3)
      assert.equal(options.scale, 0.3)
      assert.equal(options.color, rocket.color)
      close(options.position[3], -0.5)
      assert.deepEqual(options.matrix, rotation4([0, 0, 0.125]))
      calls.push(options)
    },
    end() { calls.push('end'); return 123 },
  }
  assert.equal(stage.render(renderer, stage.camera, 0.5), 123)
  stage.draw(renderer, 0.5)
  assert.equal(calls.length, 4)
  assert.equal(calls[0], 'begin')
  assert.equal(calls[2], 'end')
  assert.equal(calls[1], calls[3])
  assert.equal(ship.transform.position[3], 0)
  assert.equal(ship.body.radius, 0.2)
})

test('Stage4 real renderer projects all built-in meshes into finite primitives', () => {
  const meshes = ['tesseract', 'simplex4', 'crossPolytope4', 'box4', 'cell24', 'cell120', 'cell600']
  const stage = new Stage4({ objects: meshes.map((mesh, i) => ({
    id: mesh, mesh, scale: 0.4, position: [0, 0, 0, i * 0.1], pointSize: 2,
  })) })
  let primitives = 0
  function accept(...values) {
    assert.ok(values.every(Number.isFinite))
    primitives++
  }
  const backend = { name: 'headless', calls: 0, begin() {}, flush() { this.calls++ },
    line: accept, triangle: accept, dispose() {} }
  const renderer = new Renderer4({ width: 1280, height: 720 }, { backend })
  const stats = stage.render(renderer)
  assert.equal(stats.meshes, meshes.length)
  assert.equal(stats.vertices, 16 + 5 + 8 + 16 + 24 + 600 + 120)
  assert.equal(stats.points, stats.vertices)
  assert.equal(primitives, stats.lines + stats.triangles + stats.points)
  renderer.dispose()
  stage.dispose()
})

test('Stage4 can remove and re-add named objects, clear without losing systems and dispose', () => {
  const stage = new Stage4(sample)
  const old = stage.get('ship')
  assert.equal(stage.remove('ship'), true)
  assert.equal(stage.remove('ship'), false)
  assert.equal(stage.scene.has(old.entity), false)
  assert.equal(stage.world.bodies.length, 1)
  const fresh = stage.add(rocket)
  assert.notEqual(fresh.entity, old.entity)
  assert.equal(stage.size, 2)
  let ticks = 0
  stage.scene.addSystem(() => { ticks++ })
  stage.step()
  stage.clear()
  assert.equal(stage.tick + stage.time + stage.size + stage.scene.size + stage.world.bodies.length, 0)
  stage.step()
  assert.equal(ticks, 2)
  stage.dispose()
  stage.dispose()
  assert.throws(() => stage.add(rocket), /disposed/)
  assert.throws(() => stage.step(), /disposed/)
})

test('Stage4 rejects unknown, malformed and unsafe data before insertion', () => {
  const badConfigs = [
    null, false, 'not JSON', '{}{}'.repeat(5), [], { version: 2 }, { tick: 1.2 }, { time: Infinity },
    { camera: { view: new Array(16).fill(1) } }, { camera: { near3: 6, distance3: 5 } },
    { gravity: [0, 0, NaN, 0] }, { objects: null }, { objects: [rocket, rocket] },
    { script: 'noop' }, '{"__proto__":{"tainted":true}}', '{"camera":{"constructor":{}}}',
    { objects: new Array(4097) }, { objects: Array.from({ length: 86 }, (_, i) => ({ id: '' + i, mesh: 'cell120' })) },
    { objects: Array.from({ length: 257 }, (_, i) => ({ id: '' + i, body: {} })) },
  ]
  for (const config of badConfigs) assert.throws(() => validateStage4(config))
  assert.equal({}.tainted, undefined)
  const stage = new Stage4(sample)
  const before = stage.toJSON()
  const badObjects = [
    { id: '' }, { id: 'ship' }, { id: '  ' }, { mesh: '__proto__' }, { visible: 1 },
    { mesh: '../model.js' }, { halfExtents: [1, 2, 3, 4] }, { opacity: -1 }, { lineWidth: 1e9 },
    { color: 0x1000000 }, { scale: null }, { spin: [1, 2] }, { position: [1, 2, 3, '4'] },
    { rotation: [1, 2, 3, 4, 5, NaN] }, { body: { mass: 1e-50 } }, { body: { ccd: 'yes' } },
    { body: { shape: 'sphere', radius: 0 } }, { body: { shape: 'box', radius: 1 } },
    { body: { kinematic: true, mass: 2 } }, { body: { velocity: [0, 0, 0, 1e20] } },
    { body: { userData: 'foreign' } }, { body: { mask: 0.5 } },
  ]
  for (const obj of badObjects) assert.throws(() => stage.add({ id: 'candidate', ...obj }))
  assert.throws(() => stage.add({ id: 'getter', get scale() { throw new Error('should not run') } }), /accessors/)
  assert.deepEqual(stage.toJSON(), before)
  assert.throws(() => stage.step(-1))
  assert.throws(() => stage.render({}, stage.camera, Infinity))
  stage.get('ship').transform.position[0] = NaN
  assert.throws(() => stage.toJSON(), /position/)
})

test('Stage4 input and save arrays are detached, shape defaults scale once', () => {
  const halfExtents = [1, 2, 3, 4]
  const position = [0, 0, 0, 1]
  const stage = new Stage4({ objects: [{ id: 'box', mesh: 'box4', position,
    halfExtents, scale: 0.25, body: { kinematic: true } }] })
  position.fill(5)
  halfExtents.fill(5)
  const copy = stage.toJSON()
  copy.objects[0].position.fill(3)
  copy.camera.position.fill(4)
  const box = stage.get('box')
  assert.deepEqual([...box.transform.position], [0, 0, 0, 1])
  assert.deepEqual(box.halfExtents, [1, 2, 3, 4])
  assert.deepEqual([...box.body.halfExtents], [0.25, 0.5, 0.75, 1])
  assert.deepEqual([...stage.camera.position], [0, 0, 0, 0])
  assert.deepEqual(Stage4.fromJSON(JSON.stringify(stage)).toJSON(), stage.toJSON())
})

test('Stage4 oriented boxes follow the six authored angles, independently of render interpolation', () => {
  const stage = new Stage4()
  const plate = stage.add({
    id: 'plate', mesh: 'box4', halfExtents: [4, 1, 1, 0.2], scale: 0.5,
    spin: [0, 0, Math.PI / 2, 0, 0, 0], body: { shape: 'obb', mass: 0 },
  })
  const probe = stage.add({
    id: 'probe', mesh: 'simplex4', position: [0, 0, 0, 1.8],
    body: { radius: 0.05, sensor: true },
  })
  assert.deepEqual([...plate.body.halfExtents], [2, 0.5, 0.5, 0.1])
  assert.notEqual(plate.body.matrix, plate.transform.matrix)
  assert.equal(plate.body.obb.center, plate.transform.position)
  assert.equal(stage.step(0).length, 0)
  const [impact] = stage.step(1)
  assert.equal(impact.a, plate.body)
  assert.equal(impact.b, probe.body)
  const rotated = rotation4([0, 0, Math.PI / 2])
  assert.deepEqual(plate.body.matrix, rotated)
  stage.draw({ mesh() {} }, 0.5)
  assert.deepEqual(plate.transform.matrix, rotation4([0, 0, Math.PI / 4]))
  assert.deepEqual(plate.body.matrix, rotated)
  assert.deepEqual(stage.world.overlapSphere(probe.body.position, 0.05), [plate.body])
  const saved = stage.toJSON()
  assert.equal(saved.objects[0].body.shape, 'obb')
  assert.ok(!Object.hasOwn(saved.objects[0].body, 'matrix'))
  assert.ok(!Object.hasOwn(saved.objects[0].body, 'radius'))
  const restored = Stage4.fromJSON(JSON.stringify(saved))
  assert.deepEqual(restored.get('plate').body.matrix, rotated)
  assert.deepEqual(restored.toJSON(), saved)
  for (let i = 0; i < 12; i++) {
    stage.step(1 / 120)
    restored.step(1 / 120)
  }
  assert.deepEqual(restored.toJSON(), stage.toJSON())
  stage.dispose()
  restored.dispose()
})

test('Stage4 reads OBB poses from ECS before contact tests and keeps default boxes axis aligned', () => {
  const stage = new Stage4()
  const initial = [0.1, -0.2, 0.3, 0.8, 0.11, -0.1]
  const extents = [1.4, 0.25, 0.25, 0.04]
  const rotating = stage.add({ id: 'rotating', rotation: initial, body: {
    shape: 'obb', halfExtents: extents, mass: 0,
  } })
  const fixed = stage.add({ id: 'fixed', rotation: initial, body: { halfExtents: extents, mass: 0 } })
  assert.deepEqual(rotating.body.matrix, rotation4(initial))
  assert.equal(fixed.body.shape, 'box')
  assert.equal(fixed.body.matrix, null)
  const next = [0, 0, Math.PI / 2, 0, 0, 0]
  stage.scene.addSystem(() => { rotating.transform.rotation.set(next) })
  stage.add({ id: 'probe', position: [0, 0, 0, 1.2], body: { shape: 'sphere', radius: 0.1, sensor: true } })
  const contacts = stage.step()
  assert.equal(contacts.length, 1)
  assert.equal(contacts[0].a, rotating.body)
  assert.deepEqual(rotating.body.matrix, rotation4(next))
  for (const invalid of [
    { shape: 'obb', matrix: Array.from(rotation4(initial)) },
    { shape: 'obb', radius: 0.5 },
    { shape: 'obb', halfExtents: [1, 1, 0, 1] },
  ]) assert.throws(() => stage.add({ id: 'bad', body: invalid }))
  assert.equal(stage.size, 3)
  stage.dispose()
})

test('Stage4 and SolidRenderer4 draw a sliced rotating OBB through the same scene API', () => {
  const stage = new Stage4({ objects: [{
    id: 'solid', rotation: [0.1, -0.2, 0.3, 0, 0.2, 0.4], body: { shape: 'obb' },
  }] })
  let count = 0
  const renderer = new SolidRenderer4({ width: 960, height: 540 }, { backend: {
    begin() { count = 0 },
    draw(buffer, vertices) {
      count += vertices
      assert.ok(buffer.subarray(0, vertices * 7).every(Number.isFinite))
    },
    end() {}, dispose() {},
  } })
  const stats = stage.render(renderer)
  assert.ok(stats.triangles > 0)
  assert.equal(count, stats.triangles * 3)
  renderer.slice = 10
  assert.equal(stage.render(renderer).triangles, 0)
  assert.equal(count, 0)
  renderer.dispose()
  stage.dispose()
})
