import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Replay4 } from '../engine/replay.js'
import { Input } from '../engine/input.js'
import { GameLoop, Random } from '../engine/runtime.js'
import { Runner4 } from '../app/runner.js'

const source = () => new Input({ target: null })

test('Replay4 stores long holds once and preserves both edges and analog values', () => {
  const input = source().bind('fire', 'Space')
  const tape = new Replay4({ seed: 32 })
  tape.record(input.set('Space', 1).poll())
  for (let n = 0; n < 999; n++) tape.record(input.poll())
  tape.record(input.set('Space', 0).poll())
  tape.record(input.set('left', 0.5).set('pulse', 1).set('pulse', 0).poll())
  assert.equal(tape.length, 1002)
  assert.equal(tape.runCount, 4)
  assert.deepEqual(tape.toJSON().runs.map(r => r.count), [1, 999, 1, 1])
  const copy = Replay4.fromJSON(JSON.stringify(tape))
  const out = source()
  assert.equal(copy.play(out), true)
  assert.equal(out.pressed('fire'), true)
  copy.seek(999)
  copy.play(out)
  assert.equal(out.down('fire'), true)
  assert.equal(out.pressed('fire'), false)
  copy.play(out)
  assert.equal(out.released('fire'), true)
  copy.play(out)
  assert.equal(out.axis('left', 'right'), -0.5)
  assert.equal(out.pressed('pulse') && out.released('pulse'), true)
  assert.equal(copy.done, true)
  assert.equal(copy.play(out), false)
  assert.equal(copy.position, tape.length)
  copy.seek()
  assert.equal(copy.position, 0)
  assert.equal(copy.seed, 32)
  assert.throws(() => copy.seek(-1))
  assert.throws(() => copy.seek(1003))
})

test('Replay4 snapshots are detached and preserve transient pointer motion', () => {
  const input = source(), tape = new Replay4()
  const frame = input.snapshot()
  frame.pointer.x = 24
  frame.pointer.dx = -0.2
  frame.pointer.wheelY = 3
  frame.pointer.pressure = 0.55
  tape.record(input.poll(frame))
  frame.pointer.dx = 0
  tape.record(input.poll(frame))
  const saved = tape.toJSON()
  const copy = Replay4.fromJSON(saved)
  saved.runs[0].frame.pointer.x = 999
  assert.deepEqual(copy.toJSON(), tape.toJSON())
  assert.equal(copy.runCount, 2)
  copy.play(input)
  assert.equal(input.pointer.x, 24)
  assert.equal(input.pointer.dx, -0.2)
  assert.equal(input.pointer.wheelY, 3)
  assert.equal(input.pointer.pressure, 0.55)
  copy.play(input)
  assert.equal(input.pointer.dx, 0)
})

test('Replay4 can continue recording after playback without losing the first appended sample', () => {
  const tape = new Replay4(), input = source(), out = source()
  assert.equal(tape.done, true)
  assert.equal(tape.play(out), false)
  tape.record(input.poll())
  tape.play(out)
  assert.equal(tape.done, true)
  tape.record(input.poll())
  assert.equal(tape.runCount, 1)
  assert.equal(tape.play(out), true)
  tape.record(input.set('up', 0.5).poll())
  assert.equal(tape.runCount, 2)
  tape.play(out)
  assert.equal(out.value('up'), 0.5)
  assert.equal(tape.done, true)
})

test('Replay4 bounds the final long frame and exact-step advancement', () => {
  const input = source(), tape = new Replay4({ hz: 60 })
  for (let i = 0; i < 4; i++) tape.record(input.poll())
  const calls = []
  const loop = tape.seek(1).createLoop(source(), (dt, tick) => calls.push([dt, tick]))
  assert.ok(loop instanceof GameLoop)
  assert.equal(loop.advance(0.2), 3)
  assert.equal(loop.advance(0.2), 0)
  assert.equal(loop.tick, 4)
  assert.equal(loop.maxSteps, 8)
  assert.deepEqual(calls, [[1 / 60, 1], [1 / 60, 2], [1 / 60, 3]])
  const next = tape.seek(0).createLoop(source(), () => {})
  next.step(1000).step(1000)
  assert.equal(next.tick, 4)
  assert.equal(tape.done, true)
  assert.throws(() => next.step(-1), RangeError)
  next.dispose()
  assert.throws(() => next.advance(0), /disposed/)
})

test('Replay4 seek finds every run boundary without expanding long runs', () => {
  const tape = new Replay4(), input = source(), expected = []
  const rng = new Random(42)
  for (let i = 0; i < 300; i++) {
    if (rng.int(3) === 1) input.set('w', rng.next())
    tape.record(input.poll())
    expected.push(input.snapshot())
  }
  const out = source()
  for (let i = 299; i >= 0; i--) {
    tape.seek(i).play(out)
    assert.deepEqual(out.snapshot(), expected[i])
  }
  const data = tape.toJSON()
  data.runs = [{ count: 4000000, frame: expected[0] }]
  const long = Replay4.fromJSON(data)
  assert.equal(long.seek(3999999).play(out), true)
  assert.equal(long.done, true)
  assert.equal(long.runCount, 1)
})

test('Replay4 validates dimensions, event names, ranges, counts and payload shape', () => {
  const frame = source().snapshot()
  const run = { count: 1, frame }
  const header = { version: 1, hz: 120, seed: 9, runs: [run] }
  for (const bad of [
    null, true, [], '[]', 'bad', { ...header, extra: 1 }, { ...header, version: 2 },
    { ...header, hz: 0 }, { ...header, seed: -1 }, { ...header, runs: new Array(90001) },
    { ...header, runs: [{ ...run, count: 0 }] },
    { ...header, runs: [{ ...run, count: 0.5 }] },
    { ...header, runs: [{ ...run, count: 4000000 }, { ...run, count: 4000000 }] },
  ]) assert.throws(() => Replay4.fromJSON(bad))
  for (const changes of [
    { pressed: ['a', 'a'] }, { released: [null] }, { pressed: ['x'.repeat(129)] },
    { values: [['x', -1]] }, { values: [['x', Infinity]] }, { values: [['x', 0]] },
    { values: [['w', 1], ['w', 0.5]] }, { values: new Array(257) },
    { pointer: { ...frame.pointer, pressure: 2 } }, { pointer: { ...frame.pointer, w: 1 } },
    { pointer: { ...frame.pointer, dy: NaN } }, { pressed: undefined },
  ]) assert.throws(() => Replay4.fromJSON({ ...header, runs: [{ count: 1, frame: { ...frame, ...changes } }] }))
})

test('Runner4 complete no-damage 54-second input recording replays under variable frame durations', () => {
  const game = new Runner4().start()
  const live = source()
  const tape = new Replay4({ hz: 120, seed: 404 })
  const history = [], events = []
  const steer = d => Math.abs(d) < 0.16 ? 0 : Math.sign(d)
  const controls = sample => ({
    x: sample.axis('left', 'right'),
    y: sample.axis('down', 'up'),
    shift: Number(sample.pressed('forward')) - Number(sample.pressed('back')),
  })
  let target, reaction = 0
  const recordLoop = new GameLoop({ hz: tape.hz, update(dt, tick) {
    live.set('forward', 0).set('back', 0)
    if (tick % 4 === 0) {
      if (game.nextGate !== target) { target = game.nextGate; reaction = 6 }
      const steerNow = target && reaction-- <= 0
      const x = steerNow ? steer(target.x - game.player.position[0]) : 0
      const y = steerNow ? steer(target.y - game.player.position[1]) : 0
      const shift = steerNow ? Math.sign(target.layer - game.layer) : 0
      live.set('left', x < 0).set('right', x > 0).set('up', y > 0).set('down', y < 0)
      live.set('forward', shift > 0).set('back', shift < 0)
    }
    tape.record(live.poll())
    events.push(...game.update(dt, controls(live)))
    if (tick % 37 === 0) history.push([...game.player.position, ...game.player.velocity, game.score])
  } })
  recordLoop.step(tape.hz * game.duration)
  assert.equal(game.state, 'won')
  assert.equal(game.collected, 40)
  assert.equal(game.hp, game.maxHp)
  assert.equal(tape.length, 6480)
  assert.ok(tape.runCount < 0.1 * tape.length)
  const restored = Replay4.fromJSON(JSON.stringify(tape))
  const replayGame = new Runner4().start()
  const playback = source(), actual = [], playbackEvents = []
  const loop = restored.createLoop(playback, (dt, tick) => {
    playbackEvents.push(...replayGame.update(dt, controls(playback)))
    if (tick % 37 === 0) actual.push([...replayGame.player.position, ...replayGame.player.velocity, replayGame.score])
  })
  for (let i = 0; !restored.done && i < 12000; i++) loop.advance(i % 3 ? 1 / 144 : 1 / 30)
  assert.equal(loop.tick, tape.length)
  assert.equal(replayGame.state, 'won')
  assert.equal(replayGame.score, game.score)
  assert.deepEqual(replayGame.player.position, game.player.position)
  assert.deepEqual(actual, history)
  assert.deepEqual(playbackEvents, events)
})
