import { GameLoop } from './runtime.js'

const pointerKeys = ['x', 'y', 'dx', 'dy', 'wheelX', 'wheelY', 'pressure']
const tapeKeys = ['version', 'hz', 'seed', 'runs']
const runKeys = ['count', 'frame']
const frameKeys = ['values', 'pressed', 'released', 'pointer']
const maxTicks = 4_320_000
const maxRuns = 90_000
const maxText = 16 * 1024 * 1024

function checkObject(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length) throw new TypeError('Invalid replay object')
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key)
    if (!field || !('value' in field)) throw new TypeError('Missing replay field ' + key)
  }
}

function checkInteger(value, name, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError('Invalid replay ' + name)
  }
  return value
}

function readCodes(array, pairs) {
  if (!Array.isArray(array) || array.length > 256) throw new TypeError('Invalid replay inputs')
  const seen = new Set(), result = []
  for (const item of array) {
    if (pairs && (!Array.isArray(item) || item.length !== 2 ||
        !Number.isFinite(item[1]) || item[1] <= 0 || item[1] > 1)) {
      throw new RangeError('Invalid replay strength')
    }
    const code = pairs ? item[0] : item
    if (typeof code !== 'string' || code.length < 1 || code.length > 128 || seen.has(code)) {
      throw new TypeError('Invalid or duplicate replay code')
    }
    seen.add(code)
    result.push(pairs ? [code, item[1]] : code)
  }
  return result
}

function readFrame(frame) {
  checkObject(frame, frameKeys)
  checkObject(frame.pointer, pointerKeys)
  const pointer = {}
  for (const key of pointerKeys) {
    const n = frame.pointer[key]
    if (!Number.isFinite(n) || Math.abs(n) > 1e9 ||
        (key === 'pressure' && (n < 0 || n > 1))) throw new RangeError('Invalid pointer.' + key)
    pointer[key] = n
  }
  return {
    values: readCodes(frame.values, true),
    pressed: readCodes(frame.pressed, false),
    released: readCodes(frame.released, false),
    pointer,
  }
}

function sameFrame(a, b) {
  if (a.values.length !== b.values.length || a.pressed.length !== b.pressed.length ||
      a.released.length !== b.released.length) return false
  for (const key of pointerKeys) if (a.pointer[key] !== b.pointer[key]) return false
  for (let i = 0; i < a.values.length; i++) {
    if (a.values[i][0] !== b.values[i][0] || a.values[i][1] !== b.values[i][1]) return false
  }
  for (let i = 0; i < a.pressed.length; i++) if (a.pressed[i] !== b.pressed[i]) return false
  for (let i = 0; i < a.released.length; i++) if (a.released[i] !== b.released[i]) return false
  return true
}

// Limit execution to the exact recorded interval, including when the final
// animation frame is long enough to request many more simulation ticks.
class PlaybackLoop extends GameLoop {
  constructor(tape, input, update, render) {
    if (typeof update !== 'function') throw new TypeError('Expected playback update callback')
    super({
      hz: tape.hz, render,
      update(dt) {
        const tick = tape.position
        if (tape.play(input)) update(dt, tick)
      },
    })
    this.tape = tape
    this.tick = tape.position
  }

  step(count = 1) {
    checkInteger(count, 'step count', 0, Number.MAX_SAFE_INTEGER)
    const left = this.tape.length - this.tape.position
    super.step(Math.min(left, count))
    if (this.tape.done) this.pause()
    return this
  }

  advance(seconds) {
    const maxSteps = this.maxSteps
    this.maxSteps = Math.min(maxSteps, this.tape.length - this.tape.position)
    try {
      return super.advance(seconds)
    } finally {
      this.maxSteps = maxSteps
      if (this.tape.done) this.pause()
    }
  }
}

/** Fixed-tick input tape. Runs store one sample and an exclusive end tick. */
export class Replay4 {
  constructor({ hz = 120, seed = 0 } = {}) {
    if (!Number.isFinite(hz) || hz < 1 || hz > 1000) throw new RangeError('Invalid replay hz')
    this._hz = hz
    this._seed = checkInteger(seed, 'seed', 0, 0xffffffff)
    this._runs = []
    this._position = 0
    this._index = 0
    this._length = 0
    this._chars = 100
  }

  get hz() { return this._hz }
  get seed() { return this._seed }
  get position() { return this._position }
  get runCount() { return this._runs.length }
  get length() { return this._length }
  get done() { return this._position >= this._length }

  static fromJSON(data) {
    if (typeof data === 'string') {
      if (data.length > maxText) throw new RangeError('Replay text too large')
      data = JSON.parse(data)
    }
    checkObject(data, tapeKeys)
    if (data.version !== 1 || data.hz === undefined || data.seed === undefined) {
      throw new TypeError('Invalid replay header')
    }
    if (!Array.isArray(data.runs) || data.runs.length > maxRuns) throw new RangeError('Invalid replay runs')
    const tape = new Replay4(data)
    for (const run of data.runs) {
      checkObject(run, runKeys)
      checkInteger(run.count, 'run count', 1, maxTicks)
      tape._append(readFrame(run.frame), run.count)
    }
    return tape
  }

  _append(frame, count) {
    const end = this._length + count
    if (end > maxTicks) throw new RangeError('Replay duration exceeded')
    const last = this._runs[this._runs.length - 1]
    if (last && sameFrame(last.frame, frame)) {
      // Reading to the end, then recording another held frame, should make
      // the new input immediately playable without rewinding the old ticks.
      if (this.done) this._index--
      last.end = end
    } else {
      const chars = this._chars + JSON.stringify(frame).length + 32
      if (this._runs.length >= maxRuns || chars > maxText) throw new RangeError('Replay size exceeded')
      this._chars = chars
      this._runs.push({ frame, end })
    }
    this._length = end
  }

  // Record the already-published sample. Calling poll() here would consume
  // transient key edges a second time before the game could see them.
  record(input) {
    this._append(readFrame(input.snapshot()), 1)
    return this
  }

  play(input) {
    if (this.done) return false
    const run = this._runs[this._index]
    input.poll(run.frame)
    if (++this._position === run.end) this._index++
    return true
  }

  // A binary search locates a tick without expanding the compressed stream.
  seek(tick = 0) {
    checkInteger(tick, 'position', 0, this.length)
    let low = 0, high = this._runs.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (this._runs[mid].end <= tick) low = mid + 1
      else high = mid
    }
    this._position = tick
    this._index = low
    return this
  }

  createLoop(input, update, render) {
    return new PlaybackLoop(this, input, update, render)
  }

  toJSON() {
    let previous = 0
    const runs = this._runs.map(({ frame, end }) => {
      const count = end - previous
      previous = end
      return { count, frame: readFrame(frame) }
    })
    return { version: 1, hz: this.hz, seed: this.seed, runs }
  }
}
