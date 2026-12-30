import test from 'node:test'
import assert from 'node:assert/strict'
import { AudioBus4, spatialMix4 } from '../engine/audio.js'

const origin = [0, 0, 0, 0]
const sample = { length: 480, sampleRate: 48000 }
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' differs from ' + b)

// Test the node graph and activation rules with an in-memory host. These
// tests never open an audio device or send any sample to the system mixer.
function parameter(value = 1) {
  return {
    value, automation: [],
    setTargetAtTime(value, start, time) {
      this.value = value
      this.automation.push([value, start, time])
    },
  }
}

function node(properties = {}) {
  return {
    ...properties,
    output: null,
    connect(output) { this.output = output },
    disconnect() { this.output = null },
  }
}

class Host {
  constructor() {
    this.state = 'running'
    this.sampleRate = 48000
    this.currentTime = 2
    this.destination = node()
    this.sources = []
    this.gains = []
    this.panners = []
    this.buffers = []
    this.resumes = this.closes = 0
  }
  async resume() { this.state = 'running'; this.resumes++ }
  async close() { this.state = 'closed'; this.closes++ }
  createGain() {
    const gain = node({ gain: parameter() })
    this.gains.push(gain)
    return gain
  }
  createStereoPanner() {
    const pan = node({ pan: parameter(0) })
    this.panners.push(pan)
    return pan
  }
  createBufferSource() {
    const source = node({
      starts: 0, stops: 0, playbackRate: parameter(),
      start() { this.starts++ }, stop() { this.stops++ },
    })
    this.sources.push(source)
    return source
  }
  createBuffer(channels, length, rate) {
    const data = new Float32Array(length)
    const buffer = { channels, length, rate, getChannelData: () => data }
    this.buffers.push(buffer)
    return buffer
  }
}

function replaceGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}

test('spatial attenuation uses XYZ and independently weighted W, with a rotatable stereo axis', () => {
  assert.deepEqual(spatialMix4(origin, origin), { gain: 1, pan: 0 })
  for (let axis = 0; axis < 4; axis++) {
    const source = origin.slice()
    source[axis] = axis === 3 ? 2 : 4
    const mix = spatialMix4(source, origin)
    close(mix.gain, .5)
    close(mix.pan, axis === 0 ? 1 : 0)
  }
  close(spatialMix4([1, 3, -2, 5], [1, 3, -2, 3], [0, 0, 0, -4]).pan, -1)
  close(spatialMix4([3, 0, 0, 4], origin, [1, 0, 0, 0], 5, 1).pan, .6)
  close(spatialMix4([3, 0, 0, 4], origin, [1, 0, 0, 0], 5, 1).gain, .5)
  close(spatialMix4([-.02, 0, 0, 0], origin).pan, -.05)
  assert.deepEqual(spatialMix4([1e308, 0, 0, 0], [-1e308, 0, 0, 0]), { gain: 0, pan: 0 })
})

test('invalid coordinates, axes and limits are rejected before entering the graph', () => {
  assert.throws(() => spatialMix4([0, 0, 0], origin), RangeError)
  assert.throws(() => spatialMix4(origin, [0, 0, NaN, 0]), RangeError)
  assert.throws(() => spatialMix4(origin, origin, origin), RangeError)
  for (const options of [{ volume: 1.1 }, { range: 0 }, { wScale: Infinity }, { maxVoices: 1.5 }]) {
    assert.throws(() => new AudioBus4(options), RangeError)
  }
})

test('no audio backend stays silent and returns usable neutral results', async t => {
  replaceGlobal(t, 'AudioContext', undefined)
  replaceGlobal(t, 'webkitAudioContext', undefined)
  const bus = new AudioBus4()
  assert.equal(bus.available, false)
  assert.equal(bus.enabled, false)
  assert.equal(await bus.enable(), false)
  assert.equal(bus.effect('hit'), null)
  assert.equal(bus.play(sample), null)
  assert.equal(await bus.decode(new ArrayBuffer(0)), null)
  assert.equal(bus.activeVoices, 0)
  await bus.dispose()
})

test('lazy browser activation requires a user gesture, supports prefixed hosts and closes only once', async t => {
  const activation = { isActive: false }, hosts = []
  replaceGlobal(t, 'navigator', { userActivation: activation })
  replaceGlobal(t, 'AudioContext', undefined)
  replaceGlobal(t, 'webkitAudioContext', class extends Host {
    constructor() { super(); hosts.push(this); this.state = 'suspended' }
  })
  const bus = new AudioBus4()
  assert.equal(bus.available, true)
  assert.equal(bus.muted, true)
  assert.equal(bus.setMuted(false).enabled, false)
  assert.equal(bus.play(sample), null)
  assert.equal(await bus.enable(), false)
  assert.equal(hosts.length, 0)
  activation.isActive = true
  assert.equal(await bus.enable(), true)
  assert.equal(await bus.enable(), true)
  assert.equal(hosts.length, 1)
  const [ctx] = hosts
  assert.equal(ctx.resumes, 1)
  assert.equal(ctx.sources.length, 0)
  assert.equal(ctx.gains.length, 1)
  assert.equal(ctx.gains[0].output, ctx.destination)
  assert.equal(bus.enabled, true)
  await bus.dispose()
  await bus.dispose()
  assert.equal(ctx.closes, 1)
  assert.equal(ctx.gains[0].output, null)
  assert.equal(bus.available, false)
  assert.equal(await bus.enable(), false)
})

test('activation failure is silent and a subsequent explicit action can retry', async () => {
  const ctx = new Host()
  ctx.state = 'suspended'
  ctx.resume = () => Promise.reject(new Error('blocked by host'))
  const bus = new AudioBus4({ context: ctx })
  assert.equal(await bus.enable(), false)
  assert.equal(bus.enabled, false)
  assert.equal(bus.effect('pickup'), null)
  ctx.resume = Host.prototype.resume
  assert.equal(await bus.enable(), true)
  ctx.state = 'suspended'
  assert.equal(bus.enabled, false)
  assert.equal(bus.play(sample), null)
  assert.equal(await bus.enable(), true)
  await bus.dispose()
  assert.equal(ctx.closes, 0)
})

test('mute and dispose invalidate in-flight resume operations', async () => {
  for (const action of ['mute', 'dispose']) {
    const ctx = new Host()
    ctx.state = 'suspended'
    let finish
    ctx.resume = () => new Promise(resolve => { finish = resolve })
    const bus = new AudioBus4({ context: ctx })
    const pending = bus.enable()
    if (action === 'dispose') await bus.dispose()
    else bus.setMuted(true)
    ctx.state = 'running'
    finish()
    assert.equal(await pending, false)
    assert.equal(bus.enabled, false)
    assert.equal(ctx.gains.length, 0)
    assert.equal(bus.activeVoices, 0)
  }
})

test('live emitters use copied coordinates and smooth listener and volume changes', async () => {
  const ctx = new Host(), bus = new AudioBus4({ context: ctx, volume: .35 })
  await bus.enable()
  const source = [4, 0, 0, 0]
  const voice = bus.play(sample, source, { volume: .5, rate: 1.25, loop: true })
  const [master, gain] = ctx.gains, [pan] = ctx.panners, [input] = ctx.sources
  assert.equal(bus.activeVoices, 1)
  assert.equal(voice.ended, false)
  assert.equal(input.starts, 1)
  assert.equal(input.buffer, sample)
  assert.equal(input.loop, true)
  assert.equal(input.playbackRate.value, 1.25)
  assert.equal(input.output, gain)
  assert.equal(gain.output, pan)
  assert.equal(pan.output, master)
  close(gain.gain.value, .25)
  close(pan.pan.value, 1)
  close(master.gain.value, .35)
  source[0] = 80
  const listener = [4, 0, 0, 2]
  bus.setListener(listener, [0, 0, 0, 2]).setVolume(.75)
  listener[3] = 12
  close(gain.gain.value, .25)
  close(pan.pan.value, -1)
  close(master.gain.value, .75)
  close(bus.volume, .75)
  assert.equal(pan.pan.automation.length, 1)
  assert.equal(pan.pan.automation[0][1], ctx.currentTime)
  voice.setPosition([4, 0, 0, 2])
  close(gain.gain.value, .5)
  close(pan.pan.value, 0)
  bus.setListener([4, 0, 0, 0])
  close(pan.pan.value, 1)
  input.onended()
  assert.equal(voice.ended, true)
  assert.equal(bus.activeVoices, 0)
  assert.ok([input, gain, pan].every(node => node.output === null))
  voice.stop()
  voice.setPosition(origin)
  assert.equal(input.stops, 0)
  await bus.dispose()
})

test('bounded concurrent voices retire the oldest, including loops, and muting does not queue replay', async () => {
  const ctx = new Host(), bus = new AudioBus4({ context: ctx, maxVoices: 2 })
  await bus.enable()
  const first = bus.play(sample, undefined, { loop: true })
  const second = bus.play(sample)
  const third = bus.play(sample)
  assert.equal(first.ended, true)
  assert.equal(second.ended || third.ended, false)
  assert.equal(bus.activeVoices, 2)
  assert.equal(ctx.sources[0].stops, 1)
  bus.setMuted(true)
  assert.equal(bus.activeVoices, 0)
  assert.ok(second.ended && third.ended)
  assert.equal(bus.play(sample), null)
  assert.equal(bus.effect('pickup'), null)
  bus.setMuted(false)
  assert.equal(bus.enabled, true)
  assert.equal(ctx.sources.length, 3)
  const active = bus.play(sample)
  await bus.dispose()
  assert.equal(active.ended, true)
  assert.equal(ctx.closes, 0)
  assert.ok(ctx.sources.every(s => s.output === null && s.stops === 1))
  assert.ok(ctx.gains.every(g => g.output === null))
})

test('missing pan nodes keep distance attenuation, and source failures leave no dangling nodes', async () => {
  const ctx = new Host(), bus = new AudioBus4({ context: ctx })
  ctx.createStereoPanner = undefined
  await bus.enable()
  const voice = bus.play(sample)
  bus.setListener([30, 0, 0, 0])
  close(ctx.gains[1].gain.value, 1)
  voice.setPosition([30, 0, 0, 2])
  close(ctx.gains[1].gain.value, .5)
  assert.equal(ctx.gains[1].output, ctx.gains[0])
  voice.stop()
  ctx.createStereoPanner = () => { throw new Error('stereo is unavailable') }
  const fallback = bus.play(sample, [30, 0, 0, 2])
  close(ctx.gains[2].gain.value, .5)
  fallback.stop()
  ctx.createBufferSource = function () {
    const bad = Host.prototype.createBufferSource.call(this)
    bad.start = () => { throw new Error('unsupported buffer') }
    return bad
  }
  assert.equal(bus.play(sample), null)
  assert.equal(bus.activeVoices, 0)
  assert.equal(ctx.sources[2].output, null)
  assert.throws(() => bus.play(sample, origin, { rate: -1 }), RangeError)
  await bus.dispose()
})

test('decoding supports callback and promise hosts, preserves bytes and discards late results', async () => {
  const ctx = new Host(), bus = new AudioBus4({ context: ctx })
  const input = new Uint8Array([8, 6, 7])
  ctx.decodeAudioData = (bytes, resolve) => { new Uint8Array(bytes).fill(0); resolve(sample) }
  assert.equal(await bus.decode(input.buffer), null)
  await bus.enable()
  assert.equal(await bus.decode(input.buffer), sample)
  assert.deepEqual([...input], [8, 6, 7])
  ctx.decodeAudioData = async () => sample
  assert.equal(await bus.decode(input.buffer), sample)
  ctx.decodeAudioData = async () => { throw new Error('invalid data') }
  assert.equal(await bus.decode(input.buffer), null)
  let finish
  ctx.decodeAudioData = () => new Promise(resolve => { finish = resolve })
  const late = bus.decode(input.buffer)
  await bus.dispose()
  finish(sample)
  assert.equal(await late, null)
})

test('the three opt-in noise effects are short mono buffers, cached per bus and bounded below clipping', async () => {
  const ctx = new Host(), bus = new AudioBus4({ context: ctx })
  assert.equal(bus.effect('pickup'), null)
  assert.equal(ctx.buffers.length, 0)
  await bus.enable()
  assert.equal(bus.effect('lost'), null)
  for (const name of ['pickup', 'shift', 'hit']) {
    const a = bus.effect(name, origin), b = bus.effect(name, origin)
    const buffer = ctx.sources.at(-1).buffer
    assert.equal(ctx.sources.at(-2).buffer, buffer)
    assert.equal(buffer.channels, 1)
    assert.equal(buffer.rate, ctx.sampleRate)
    assert.ok(buffer.length <= .18 * ctx.sampleRate)
    const data = buffer.getChannelData(0)
    assert.ok(data.every(value => Number.isFinite(value) && Math.abs(value) < 1))
    assert.ok(data.some(value => Math.abs(value) > .25))
    close(data[0], 0)
    close(data.at(-1), 0)
    a.stop()
    b.stop()
  }
  assert.equal(ctx.buffers.length, 3)
  assert.equal(bus.activeVoices, 0)
  await bus.dispose()
})
