// Web Audio is optional. Importing this module and constructing a bus are
// silent on every platform, including servers and workers with no audio API.
const RIGHT = [1, 0, 0, 0]
const effects = new Map([['pickup', .095], ['hit', .18], ['shift', .16]])

function positive(x, label) {
  if (!Number.isFinite(x) || x <= 0) throw new RangeError(label + ' must be positive and finite')
  return x
}

function level(x) {
  if (!Number.isFinite(x) || x < 0 || x > 1) throw new RangeError('Volume must be in [0, 1]')
  return x
}

function checkVector(p) {
  if (!p || p.length !== 4 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ||
      !Number.isFinite(p[2]) || !Number.isFinite(p[3])) throw new RangeError('Expected a finite 4D vector')
  return p
}

function rightLength(right) {
  checkVector(right)
  return positive(Math.hypot(right[0], right[1], right[2], right[3]), 'Right vector length')
}

// Distance weights W independently. Azimuth instead uses the actual 4D
// direction, so a rotated listener can hear W as its left/right axis.
function mix(source, listener, right, length, range, wScale, out) {
  const x = source[0] - listener[0], y = source[1] - listener[1]
  const z = source[2] - listener[2], w = source[3] - listener[3]
  const d = Math.hypot(x, y, z, w * wScale) / range
  out.gain = 1 / (1 + d * d)
  if (out.gain === 0) {
    out.pan = 0
    return out
  }
  // Soften the singularity when a moving source crosses the listener.
  const radius = Math.max(range * .1, Math.hypot(x, y, z, w), Number.MIN_VALUE)
  const pan = (x / radius * (right[0] / length) + y / radius * (right[1] / length) +
    z / radius * (right[2] / length) + w / radius * (right[3] / length))
  out.pan = Math.max(-1, Math.min(1, pan))
  return out
}

export function spatialMix4(source, listener, right = RIGHT, range = 4, wScale = 2) {
  return mix(checkVector(source), checkVector(listener), right, rightLength(right),
    positive(range, 'Range'), positive(wScale, 'W scale'), {})
}

function smooth(param, value, context, immediate = false) {
  if (immediate || !param.setTargetAtTime) param.value = value
  else param.setTargetAtTime(value, context.currentTime, .009)
}

function disconnect(node) {
  try { node?.disconnect() } catch { /* The host may already have closed a shared context. */ }
}

class Voice4 {
  constructor(bus, volume, position) {
    this._bus = bus
    this._volume = volume
    this._position = position == null ? null : new Float64Array(position)
    this._mix = { gain: 1, pan: 0 }
    this._source = this._gain = this._pan = null
  }

  get ended() { return this._bus === null }

  setPosition(position) {
    if (this.ended) return
    checkVector(position)
    if (!this._position) this._position = new Float64Array(4)
    this._position.set(position)
    this._update()
  }

  _update(initial = false) {
    const state = this._mix, bus = this._bus
    const gain = state.gain, pan = state.pan
    if (this._position) {
      mix(this._position, bus._listener, bus._right, 1, bus._range, bus._wScale, state)
    }
    if (initial || state.gain !== gain) smooth(this._gain.gain, this._volume * state.gain, bus._ctx, initial)
    if (this._pan && (initial || state.pan !== pan)) smooth(this._pan.pan, state.pan, bus._ctx, initial)
  }

  _release() {
    if (this.ended) return
    this._bus._voices.delete(this)
    if (this._source) this._source.onended = null
    disconnect(this._source)
    disconnect(this._gain)
    disconnect(this._pan)
    this._bus = this._source = this._gain = this._pan = null
  }

  stop() {
    if (this.ended) return
    try { this._source?.stop() } catch { /* Already stopped or never started. */ }
    this._release()
  }
}

// Three isolated, non-musical noise transients. Synthesize each only once
// after explicit activation. Filter coefficients follow the device rate.
function synthesize(ctx, name) {
  const rate = ctx.sampleRate, duration = effects.get(name)
  const buffer = ctx.createBuffer(1, Math.ceil(rate * duration), rate)
  const samples = buffer.getChannelData(0)
  let seed = 0x5d31b01, low = 0, mid = 0, peak = 0
  const pickup = name === 'pickup', hit = name === 'hit'
  const tau = 2 * Math.PI / rate
  const a = 1 - Math.exp(-tau * (pickup ? 3400 : 185))
  const b = 1 - Math.exp(-tau * (pickup ? 8100 : 1350))
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1, t = i / (samples.length - 1)
    const sweep = 175 + t * t * 4200
    low += (noise - low) * (pickup || hit ? a : 1 - Math.exp(-tau * sweep * .5))
    mid += (noise - mid) * (pickup || hit ? b : 1 - Math.exp(-tau * sweep * 1.6))
    let value
    if (pickup) {
      value = (mid - low) * Math.min(1, 80 * t) * (1 - t) ** 4
    } else if (hit) {
      value = (low + .24 * mid + .15 * noise * (1 - t) ** 15) * Math.min(1, 55 * t) * (1 - t) ** 2
    } else {
      value = (mid - low) * t * (1 - t) ** 2
    }
    peak = Math.max(peak, Math.abs(value))
    samples[i] = value
  }
  const factor = (hit ? .88 : pickup ? .53 : .64) / (peak || 1)
  for (let i = 0; i < samples.length; i++) samples[i] *= factor
  return buffer
}

function audioConstructor() {
  return globalThis.AudioContext ?? globalThis.webkitAudioContext
}

export class AudioBus4 {
  constructor({ volume = .45, range = 4, wScale = 2, maxVoices = 24, context = null } = {}) {
    if (!Number.isSafeInteger(maxVoices) || maxVoices < 1) throw new RangeError('Invalid voice limit')
    this._volume = level(volume)
    this._range = positive(range, 'Range')
    this._wScale = positive(wScale, 'W scale')
    this._maxVoices = maxVoices
    this._ctx = context
    this._owned = context == null
    this._listener = new Float64Array(4)
    this._right = new Float64Array(RIGHT)
    this._voices = new Set()
    this._buffers = new Map()
    this._master = null
    this._generation = 0
    this._disposed = this._approved = false
    this._muted = true
  }

  get available() {
    return !this._disposed && (this._ctx ? this._ctx.state !== 'closed' : typeof audioConstructor() === 'function')
  }
  get enabled() {
    return this._approved && !this._muted && this._ctx?.state === 'running'
  }
  get muted() { return this._muted }
  get volume() { return this._volume }
  get activeVoices() { return this._voices.size }

  // Call directly from a user gesture. Do not await asset work first, as the
  // browser may expire transient user activation before resume() is reached.
  async enable() {
    if (this.enabled) return true
    if (!this.available || globalThis.navigator?.userActivation?.isActive === false) return false
    const generation = ++this._generation
    try {
      if (!this._ctx) {
        const Context = audioConstructor()
        this._ctx = new Context()
      }
      const ctx = this._ctx
      if (ctx.state !== 'running') await ctx.resume()
      if (generation !== this._generation || ctx.state !== 'running') return false
      if (!this._master) {
        const master = ctx.createGain()
        master.gain.value = this._volume
        master.connect(ctx.destination)
        this._master = master
      }
      this._approved = true
      this._muted = false
      return true
    } catch {
      return false
    }
  }

  setMuted(muted) {
    if (this._disposed) return this
    if (muted) {
      this._generation++
      this._muted = true
      this.stopAll()
    } else if (this._approved && this._ctx.state === 'running') {
      this._muted = false
    }
    return this
  }

  setVolume(volume) {
    this._volume = level(volume)
    if (this._master) smooth(this._master.gain, volume, this._ctx)
    return this
  }

  setListener(position, right = this._right) {
    checkVector(position)
    if (right !== this._right) {
      const length = rightLength(right)
      for (let i = 0; i < 4; i++) this._right[i] = right[i] / length
    }
    this._listener.set(position)
    for (const voice of this._voices) if (voice._position) voice._update()
    return this
  }

  async decode(bytes) {
    const ctx = this._ctx
    if (!this._approved || !this.available) return null
    try {
      // decodeAudioData can detach its input. Preserve the caller's copy.
      const buffer = await new Promise((resolve, reject) => {
        const pending = ctx.decodeAudioData(bytes.slice(0), resolve, reject)
        pending?.then(resolve, reject)
      })
      return this.available ? buffer : null
    } catch {
      return null
    }
  }

  play(buffer, position, { volume = 1, rate = 1, loop = false } = {}) {
    if (!this.enabled || !buffer) return null
    if (position != null) checkVector(position)
    positive(rate, 'Playback rate')
    const ctx = this._ctx
    const voice = new Voice4(this, level(volume), position)
    try {
      const source = voice._source = ctx.createBufferSource()
      const gain = voice._gain = ctx.createGain()
      source.buffer = buffer
      source.playbackRate.value = rate
      source.loop = Boolean(loop)
      source.connect(gain)
      try { voice._pan = ctx.createStereoPanner?.() } catch { /* Mono fallback. */ }
      if (voice._pan) {
        gain.connect(voice._pan)
        voice._pan.connect(this._master)
      } else gain.connect(this._master)
      voice._update(true)
      source.onended = () => voice._release()
      this._voices.add(voice)
      source.start()
      if (this._voices.size > this._maxVoices) this._voices.values().next().value.stop()
      return voice
    } catch {
      voice.stop()
      return null
    }
  }

  effect(name, position) {
    if (!this.enabled || !effects.has(name)) return null
    if (!this._buffers.has(name)) {
      try { this._buffers.set(name, synthesize(this._ctx, name)) } catch { return null }
    }
    return this.play(this._buffers.get(name), position)
  }

  stopAll() {
    for (const voice of this._voices) voice.stop()
  }

  async dispose() {
    if (this._disposed) return
    this.setMuted(true)
    this._disposed = true
    this._approved = false
    this._buffers.clear()
    disconnect(this._master)
    const ctx = this._ctx
    this._ctx = this._master = null
    if (this._owned && ctx && ctx.state !== 'closed') {
      try { await ctx.close() } catch { /* Already unavailable. */ }
    }
  }
}
