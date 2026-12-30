// Fixed-step scheduling, dense entity storage and reproducible random numbers.
// No DOM access at module load. Both the scheduler and the clock can be driven
// manually for tests, simulation on a server, or playback.

const noop = () => {};

function requestFrame(callback) {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return globalThis.requestAnimationFrame(callback);
  }
  return setTimeout(() => callback(globalThis.performance?.now() ?? Date.now()), 16);
}

function cancelFrame(id) {
  if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(id);
  else clearTimeout(id);
}

function checkCount(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(name + ' must be a non-negative safe integer');
  }
}

export class GameLoop {
  constructor({
    hz = 120, maxSteps = 8, maxFrame = 0.25, update = noop, render = noop,
    requestFrame: request = requestFrame, cancelFrame: cancel = cancelFrame,
    visibility = globalThis.document,
  } = {}) {
    if (!(hz > 0 && Number.isFinite(hz) && Number.isFinite(1 / hz)) ||
        !(maxFrame > 0 && Number.isFinite(maxFrame) && Number.isFinite(maxFrame * hz)) ||
        !Number.isSafeInteger(maxSteps) || maxSteps < 1) {
      throw new RangeError('Invalid fixed-step configuration');
    }
    if (![request, cancel, update, render].every(fn => typeof fn === 'function')) {
      throw new TypeError('Loop callbacks must be functions');
    }
    this.hz = hz;
    this.dt = 1 / hz;
    this.maxSteps = maxSteps;
    this.maxFrame = maxFrame;
    this.update = update;
    this.render = render;
    this.tick = 0;
    this.alpha = 0;
    this.droppedTime = 0;
    this._state = 'stopped';
    this._request = request;
    this._cancel = cancel;
    this._visibility = visibility;
    this._pending = null;
    this._last = null;
    this._busy = false;
    this._epoch = 0;
    this._onVisibility = () => {
      this._unschedule();
      if (this.running) this._schedule();
    };
    this._frame = now => {
      this._pending = null;
      if (!this.running || this._visibility?.hidden) return;
      const seconds = this._last === null ? 0 : Math.max(0, (now - this._last) / 1000);
      this._last = now;
      try {
        this.advance(seconds);
        this._schedule();
      } catch (error) {
        this.stop();
        throw error;
      }
    };
  }

  get running() { return this._state === 'running'; }
  get paused() { return this._state === 'paused'; }
  get disposed() { return this._state === 'disposed'; }
  get time() { return this.tick * this.dt; }

  _schedule() {
    if (this.running && this._pending === null && !this._visibility?.hidden) {
      this._pending = this._request(this._frame);
    }
  }

  _unschedule() {
    if (this._pending !== null) this._cancel(this._pending);
    this._pending = this._last = null;
    this._epoch++;
  }

  start() {
    if (this.disposed) throw new Error('GameLoop disposed');
    if (this.running) return this;
    this._state = 'running';
    this._visibility?.addEventListener('visibilitychange', this._onVisibility);
    this._schedule();
    return this;
  }

  pause() {
    if (this.running) {
      this._state = 'paused';
      this._unschedule();
      this._visibility?.removeEventListener('visibilitychange', this._onVisibility);
    }
    return this;
  }

  resume() {
    return this.paused ? this.start() : this;
  }

  stop() {
    if (!this.disposed) {
      this._state = 'stopped';
      this._unschedule();
      this._visibility?.removeEventListener('visibilitychange', this._onVisibility);
      this.alpha = 0;
    }
    return this;
  }

  dispose() {
    this.stop();
    this._state = 'disposed';
    this.update = this.render = noop;
    this._visibility = null;
  }

  _enter() {
    if (this.disposed) throw new Error('GameLoop disposed');
    if (this._busy) throw new Error('Reentrant GameLoop update');
    this._busy = true;
  }

  // One call executes exactly count ticks without rendering or wall-clock caps.
  step(count = 1) {
    checkCount(count, 'count');
    this._enter();
    const epoch = this._epoch;
    try {
      for (let i = 0; i < count && epoch === this._epoch; i++) {
        this.update(this.dt, this.tick);
        this.tick++;
      }
    } finally {
      this._busy = false;
    }
    return this;
  }

  // Accumulate in fractions of a tick. Drop only whole excess ticks so a
  // slow frame cannot reset interpolation or create a permanent catch-up loop.
  advance(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid frame duration');
    this._enter();
    const elapsed = Math.min(seconds, this.maxFrame);
    const total = this.alpha + elapsed * this.hz;
    const whole = Math.floor(total + 1e-10);
    const steps = Math.min(whole, this.maxSteps);
    this.alpha = Math.max(0, total - whole);
    this.droppedTime += (seconds - elapsed) + (whole - steps) * this.dt;
    const epoch = this._epoch;
    let completed = 0;
    try {
      while (completed < steps && epoch === this._epoch) {
        this.update(this.dt, this.tick);
        this.tick++;
        completed++;
      }
      if (epoch === this._epoch) this.render(this.alpha, elapsed);
    } finally {
      this._busy = false;
    }
    return completed;
  }
}

/** A small deterministic Mulberry32 stream. Its entire state is one uint32. */
export class Random {
  constructor(seed = 0) {
    this.state = seed >>> 0;
  }

  nextU32() {
    let a = this.state = (this.state + 0x6d2b79f5) >>> 0;
    a = Math.imul(a ^ (a >>> 15), a | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return (a ^ (a >>> 14)) >>> 0;
  }

  next() { return this.nextU32() / 4294967296; }

  range(min, max) { return min + (max - min) * this.next(); }

  int(limit) {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 4294967296) {
      throw new RangeError('Expected integer limit in [1, 2^32]');
    }
    // Avoid modulo bias when the range does not divide 2^32.
    const cutoff = 4294967296 - 4294967296 % limit;
    let x;
    do { x = this.nextU32(); } while (x >= cutoff);
    return x % limit;
  }
}

function checkName(name) {
  if (typeof name !== 'string' || !name.length) throw new TypeError('Expected a component name');
}

// A table contains all entities with precisely the same component set. The
// dense arrays are kept stable so cached views survive row moves and clear().
class Table {
  constructor(names) {
    this.names = names;
    this.ids = [];
    this.columns = new Map(names.map(name => [name, []]));
  }

  erase(row, records) {
    const last = this.ids.pop();
    if (row < this.ids.length) {
      this.ids[row] = last;
      records.get(last).row = row;
    }
    for (const column of this.columns.values()) {
      const value = column.pop();
      if (row < column.length) column[row] = value;
    }
  }
}

class View {
  constructor(scene, names) {
    this._scene = scene;
    this._names = names;
    this._matches = [];
    this._checked = 0;
  }

  each(fn) {
    const scene = this._scene;
    scene._assertAlive();
    const names = this._names;
    while (this._checked < scene._tables.length) {
      const table = scene._tables[this._checked++];
      const columns = names.map(name => table.columns.get(name));
      if (columns.every(Boolean)) this._matches.push([table.ids, ...columns]);
    }
    let visited = 0;
    scene._reading++;
    try {
      for (let i = 0; i < this._matches.length; i++) {
        const m = this._matches[i];
        const ids = m[0], a = m[1], b = m[2], c = m[3], d = m[4];
        const count = ids.length;
        visited += count;
        // No maps, temporary row objects or argument arrays in common queries.
        switch (names.length) {
          case 0: for (let j = 0; j < count; j++) fn(ids[j]); break;
          case 1: for (let j = 0; j < count; j++) fn(ids[j], a[j]); break;
          case 2: for (let j = 0; j < count; j++) fn(ids[j], a[j], b[j]); break;
          case 3: for (let j = 0; j < count; j++) fn(ids[j], a[j], b[j], c[j]); break;
          case 4: for (let j = 0; j < count; j++) fn(ids[j], a[j], b[j], c[j], d[j]); break;
          default: {
            const args = new Array(m.length);
            for (let j = 0; j < count; j++) {
              for (let k = 0; k < m.length; k++) args[k] = m[k][j];
              fn(...args);
            }
          }
        }
      }
    } finally {
      if (--scene._reading === 0) scene._flush();
    }
    return visited;
  }
}

export class Scene {
  constructor() {
    this._next = 1;
    this._records = new Map();
    this._tables = [];
    this._bySignature = new Map();
    this._views = new Map();
    this._systems = [];
    this._reading = 0;
    this._pending = [];
    this._updating = false;
    this.tick = 0;
    this.disposed = false;
  }

  get size() { return this._records.size; }

  _assertAlive() {
    if (this.disposed) throw new Error('Scene disposed');
  }

  _table(names) {
    names.sort();
    const signature = JSON.stringify(names);
    let table = this._bySignature.get(signature);
    if (!table) {
      table = new Table(names);
      this._tables.push(table);
      this._bySignature.set(signature, table);
    }
    return table;
  }

  _flush() {
    if (this._pending.length === 0) return;
    const pending = this._pending;
    this._pending = [];
    for (const action of pending) action();
  }

  _insert(id, table, values) {
    const row = table.ids.length;
    // Read accessor-backed components before publishing a row. A getter that
    // throws must not leave the remaining columns misaligned.
    try {
      for (const name of table.names) table.columns.get(name).push(values[name]);
    } catch (error) {
      for (const column of table.columns.values()) column.length = row;
      throw error;
    }
    table.ids.push(id);
    this._records.set(id, { table, row });
  }

  create(components = {}) {
    this._assertAlive();
    const names = Object.keys(components);
    for (const name of names) checkName(name);
    const table = this._table(names);
    const id = this._next++;
    if (this._reading) {
      const copy = { ...components };
      this._pending.push(() => this._insert(id, table, copy));
    } else {
      this._insert(id, table, components);
    }
    return id;
  }

  has(id, name) {
    const record = this._records.get(id);
    return !!record && (name === undefined || record.table.columns.has(name));
  }

  get(id, name) {
    const record = this._records.get(id);
    return record?.table.columns.get(name)?.[record.row];
  }

  _move(id, record, target, added, value) {
    const { table, row } = record;
    for (const name of target.names) {
      target.columns.get(name).push(name === added ? value : table.columns.get(name)[row]);
    }
    table.erase(row, this._records);
    record.table = target;
    record.row = target.ids.length;
    target.ids.push(id);
  }

  set(id, name, value) {
    this._assertAlive();
    checkName(name);
    if (this._reading) {
      this._pending.push(() => this.set(id, name, value));
      return true;
    }
    const record = this._records.get(id);
    if (!record) return false;
    const column = record.table.columns.get(name);
    if (column) column[record.row] = value;
    else this._move(id, record, this._table([...record.table.names, name]), name, value);
    return true;
  }

  remove(id, name) {
    this._assertAlive();
    checkName(name);
    if (this._reading) {
      this._pending.push(() => this.remove(id, name));
      return true;
    }
    const record = this._records.get(id);
    if (!record?.table.columns.has(name)) return false;
    this._move(id, record, this._table(record.table.names.filter(n => n !== name)));
    return true;
  }

  destroy(id) {
    this._assertAlive();
    if (this._reading) {
      this._pending.push(() => this.destroy(id));
      return true;
    }
    const record = this._records.get(id);
    if (!record) return false;
    record.table.erase(record.row, this._records);
    return this._records.delete(id);
  }

  clear() {
    this._assertAlive();
    if (this._reading) {
      this._pending.push(() => this.clear());
      return;
    }
    this._records.clear();
    for (const table of this._tables) {
      table.ids.length = 0;
      for (const column of table.columns.values()) column.length = 0;
    }
  }

  view(...names) {
    this._assertAlive();
    for (const name of names) checkName(name);
    const key = JSON.stringify(names);
    let view = this._views.get(key);
    if (!view) {
      view = new View(this, names);
      this._views.set(key, view);
    }
    return view;
  }

  each(names, fn) {
    return (typeof names === 'string' ? this.view(names) : this.view(...names)).each(fn);
  }

  // Systems are copy-on-write. A system added mid-update starts next tick,
  // and a removed system will not run later in the same tick.
  addSystem(system, order = 0) {
    this._assertAlive();
    if (typeof system === 'function') system = { update: system };
    if (typeof system?.update !== 'function' || !Number.isFinite(order)) {
      throw new TypeError('Expected system with update() and finite order');
    }
    const entry = { system, order, active: true };
    system.start?.(this);
    this._assertAlive();
    this._systems = [...this._systems, entry].sort((a, b) => a.order - b.order);
    return () => {
      if (!entry.active) return false;
      entry.active = false;
      this._systems = this._systems.filter(item => item !== entry);
      system.stop?.(this);
      return true;
    };
  }

  update(dt, tick = this.tick) {
    this._assertAlive();
    if (this._updating) throw new Error('Reentrant Scene update');
    if (dt < 0 || !Number.isFinite(dt)) throw new RangeError('Invalid dt');
    checkCount(tick, 'tick');
    this._updating = true;
    try {
      for (const entry of this._systems) {
        if (entry.active) entry.system.update(this, dt, tick);
      }
      this.tick = tick + 1;
    } finally {
      this._updating = false;
    }
  }

  dispose() {
    if (this.disposed) return;
    if (this._reading) throw new Error('Dispose scene outside each()');
    this.disposed = true;
    const systems = this._systems;
    this._systems = [];
    let failure;
    for (let i = systems.length - 1; i >= 0; i--) {
      const entry = systems[i];
      if (!entry.active) continue;
      entry.active = false;
      try {
        entry.system.stop?.(this);
      } catch (error) {
        failure ??= error;
      }
    }
    this._records.clear();
    for (const view of this._views.values()) view._matches.length = 0;
    this._views.clear();
    this._bySignature.clear();
    this._tables.length = 0;
    if (failure) throw failure;
  }
}
