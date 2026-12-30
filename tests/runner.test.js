import test from 'node:test'
import assert from 'node:assert/strict'
import { Runner4 } from '../app/runner.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' != ' + expected)

test('runner exposes a waiting scene, and only advances when started', () => {
  const game = new Runner4()
  assert.equal(game.state, 'ready')
  game.update(1, { x: 1, y: 1, shift: 1 })
  near(game.elapsed, 0)
  assert.equal(game.layer, 0)
  assert.deepEqual([...game.player.position], [0, 0, 0, 0])
  assert.equal(game.nextGate, game.gates[0])
  assert.equal(game.crystals.length, 40)
  assert.ok(game.obstacles.every(b => b.halfExtents.every(n => n > 0)))
  assert.ok(game.obstacles.some(b => b.userData.kind === 'block'))
  assert.throws(() => game.update(-1), RangeError)
  game.start().update(0.5)
  assert.equal(game.state, 'running')
  near(game.elapsed, 0.5)
  assert.ok(game.progress > 0)
  assert.ok(game.player.position[2] < 0)
})

test('phase change takes real W travel and only the matching crystal is collected', () => {
  const game = new Runner4().start()
  const events = game.update(1 / 240, { shift: 1 })
  assert.equal(game.layer, 1)
  assert.equal(events[0].type, 'shift')
  assert.equal(game.player.position[3], 0)
  game.update(1 / 12 - 1 / 240)
  near(game.player.position[3], 0.5)
  game.update(1 / 12)
  near(game.player.position[3], 1)
  game.update(1.2, { shift: 1 })
  assert.equal(game.events.length, 0)
  assert.equal(game.layer, 1)
  assert.equal(game.collected, 0)
  assert.equal(game.crystals[0].enabled, true)
  game.update(2, { shift: -1 })
  assert.equal(game.collected, 1)
  assert.equal(game.crystals[1].enabled, false)
  assert.ok(game.events.some(e => e.type === 'pickup'))
  game.update(0.2, { shift: -1 })
  near(game.player.position[3], -1)
  game.update(0.2, { shift: -1 })
  near(game.player.position[3], -1)
})

test('channel bounds include the ship radius and a wall impact consumes one life', () => {
  const game = new Runner4().start()
  game.update(3.2, { x: 1, y: -1 })
  near(game.player.position[0], game.halfWidth - game.player.radius)
  near(game.player.position[1], -game.halfHeight + game.player.radius)
  assert.equal(game.events.filter(e => e.type === 'hit').length, 1)
  assert.equal(game.hp, game.maxHp - 1)
  assert.ok(game.invulnerable > 0)
  game.update(1.5)
  near(game.invulnerable, 0)
  assert.equal(game.hp, game.maxHp - 1)
})

test('fixed-tick control playback is deterministic under different frame partitions', () => {
  const fast = new Runner4().start()
  const slow = new Runner4().start()
  const eventsA = [], eventsB = []
  for (let i = 0; i < 15; i++) {
    const x = (i % 3) - 1, y = i % 2 ? -1 : 1, shift = i % 2 ? 1 : -1
    eventsA.push(...fast.update(1, { x, y, shift }))
    for (let j = 0; j < 144; j++) {
      eventsB.push(...slow.update(1 / 144, { x, y, shift: j ? 0 : shift }))
    }
  }
  assert.deepEqual(eventsA, eventsB)
  assert.deepEqual(fast.player.position, slow.player.position)
  assert.deepEqual(fast.player.velocity, slow.player.velocity)
  assert.equal(fast.score, slow.score)
  assert.equal(fast.hp, slow.hp)
  assert.equal(fast.elapsed, slow.elapsed)
})

test('unattended flight fails, stops and can restart in the same world', () => {
  const game = new Runner4().start()
  const count = game.world.bodies.length
  game.update(60)
  assert.equal(game.state, 'lost')
  assert.equal(game.hp, 0)
  assert.equal(game.events.at(-1).type, 'lost')
  const stoppedAt = game.elapsed
  game.update(1, { x: 1 })
  assert.equal(game.elapsed, stoppedAt)
  assert.equal(game.events.length, 0)
  game.start()
  assert.equal(game.state, 'running')
  assert.equal(game.score, 0)
  assert.equal(game.hp, game.maxHp)
  assert.equal(game.world.bodies.length, count)
  assert.ok(game.crystals.every(b => b.enabled))
  game.reset()
  assert.equal(game.state, 'ready')
  assert.equal(game.world.time, 0)
})

test('every marked gate has an unobstructed 4D path and every crystal is reachable', () => {
  const game = new Runner4()
  for (const gate of game.gates) {
    const center = [gate.x, gate.y, gate.z + 6, gate.layer]
    const hit = game.world.sweepSphere(center, game.player.radius, [0, 0, -7, 0], {
      includeSensors: true, ignore: game.player, filter: body => body.userData.kind !== 'crystal',
    })
    assert.equal(hit, null, 'Blocked gate ' + gate.index)
  }
})

test('30 Hz keyboard-only flight with delayed reactions wins all 40 crystals without damage', () => {
  const game = new Runner4().start()
  let gate = null, wait = 0, pickups = 0
  const steer = d => Math.abs(d) > 0.16 ? Math.sign(d) : 0
  for (let frame = 0; frame < game.duration * 30; frame++) {
    if (gate !== game.nextGate) {
      gate = game.nextGate
      wait = 6  // 200 ms to recognize the next gate
    }
    const [x, y] = game.player.position
    const input = !gate || wait-- > 0 ? {} : {
      x: steer(gate.x - x), y: steer(gate.y - y), shift: Math.sign(gate.layer - game.layer),
    }
    game.update(1 / 30, input)
    pickups += game.events.filter(e => e.type === 'pickup').length
  }
  assert.equal(game.state, 'won')
  assert.equal(game.elapsed, 54)
  assert.equal(game.nextGate, null)
  assert.equal(game.progress, 1)
  assert.equal(game.distance, game.length)
  assert.equal(game.hp, game.maxHp)
  assert.equal(game.collected, game.crystals.length)
  assert.equal(pickups, game.crystals.length)
  assert.equal(game.events.at(-1).type, 'won')
  assert.ok(game.score > game.length * 10 + pickups * 100)
  game.start()
  assert.equal(game.elapsed, 0)
  assert.equal(game.collected, 0)
})
