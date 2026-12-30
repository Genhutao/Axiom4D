// DOM events accumulate between simulation ticks. poll() publishes a stable
// sample, including both edges of a key tapped entirely between two ticks.
const pointerFields = ['x', 'y', 'dx', 'dy', 'wheelX', 'wheelY', 'pressure'];

function makePointer() {
  return { x: 0, y: 0, dx: 0, dy: 0, wheelX: 0, wheelY: 0, pressure: 0 };
}

function checkCode(code) {
  if (typeof code !== 'string' || !code.length) throw new TypeError('Expected input code');
}

function editable(target) {
  return target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName);
}

export class Input {
  constructor({
    target = globalThis.window ?? null,
    element = target,
    bindings = {},
    preventDefault = false,
    deadzone = 0.15,
    gamepad = 0,
    getGamepads = target?.navigator?.getGamepads?.bind(target.navigator),
  } = {}) {
    if (!(Number.isFinite(deadzone) && deadzone >= 0 && deadzone < 1)) {
      throw new RangeError('Expected a deadzone in [0, 1)');
    }
    this.deadzone = deadzone;
    this.gamepad = gamepad;
    this.pointer = makePointer();
    this._pendingPointer = makePointer();
    this._bindings = new Map();
    this._actions = new Map();
    this._raw = new Map();
    this._live = new Map();
    this._values = new Map();
    this._pressed = new Set();
    this._released = new Set();
    this._pressQueue = new Set();
    this._releaseQueue = new Set();
    this._dirty = false;
    this._cleanup = [];
    this._mouse = new Set();
    this._pointerId = null;
    this._hasPosition = false;
    this._getGamepads = getGamepads;
    this._buttonCodes = [];
    this._axisCodes = [];
    this._focused = true;
    this.disposed = false;
    for (const [name, codes] of Object.entries(bindings)) this.bind(name, codes);
    if (target || element) this._attach(target, element, preventDefault);
  }

  bind(name, codes) {
    checkCode(name);
    codes = typeof codes === 'string' ? [codes] : Array.from(codes);
    for (const code of codes) checkCode(code);
    for (const code of this._bindings.get(name) ?? []) {
      const actions = this._actions.get(code);
      actions?.delete(name);
      if (!actions?.size) this._actions.delete(code);
    }
    this._bindings.set(name, codes);
    for (const code of codes) {
      if (!this._actions.has(code)) this._actions.set(code, new Set());
      this._actions.get(code).add(name);
    }
    this._refresh(name);
    return this;
  }

  _refresh(name) {
    // Raw codes are usable directly, including virtual controls from a HUD.
    let next = this._raw.get(name) ?? 0;
    const codes = this._bindings.get(name);
    if (codes) {
      for (let i = 0; i < codes.length; i++) next = Math.max(next, this._raw.get(codes[i]) ?? 0);
    }
    const previous = this._live.get(name) ?? 0;
    if (next === previous) return;
    if (next) this._live.set(name, next);
    else this._live.delete(name);
    if (!previous) this._pressQueue.add(name);
    if (!next) this._releaseQueue.add(name);
    this._dirty = true;
  }

  // A pending value, visible on the next poll(). Zero releases the source.
  set(code, value) {
    if (this.disposed) return this;
    checkCode(code);
    const next = Math.min(1, Math.max(0, Number(value) || 0));
    if ((this._raw.get(code) ?? 0) === next) return this;
    if (next) this._raw.set(code, next);
    else this._raw.delete(code);
    this._refresh(code);
    const actions = this._actions.get(code);
    if (actions) for (const action of actions) this._refresh(action);
    return this;
  }

  value(name) { return this._values.get(name) ?? 0; }
  down(name) { return this._values.has(name); }
  pressed(name) { return this._pressed.has(name); }
  released(name) { return this._released.has(name); }
  axis(negative, positive) { return this.value(positive) - this.value(negative); }

  _listen(target, type, fn, options) {
    if (!target?.addEventListener) return;
    target.addEventListener(type, fn, options);
    this._cleanup.push(() => target.removeEventListener(type, fn, options));
  }

  _attach(target, element, preventDefault) {
    const doc = element?.ownerDocument ?? target?.document;
    const prevent = (event, code) => {
      if (preventDefault && this._actions.has(code) && !event.ctrlKey && !event.metaKey &&
          !event.altKey && !editable(event.target)) event.preventDefault();
    };
    this._listen(target, 'keydown', event => {
      if (!event.code || event.isComposing || editable(event.target)) return;
      prevent(event, event.code);
      if (!event.repeat) this.set(event.code, 1);
    });
    this._listen(target, 'keyup', event => {
      // Keyup may occur over a text field after focus changed.
      if (!event.code) return;
      prevent(event, event.code);
      this.set(event.code, 0);
    });
    const blur = () => {
      this._focused = false;
      this._releaseCapture();
      for (const code of this._raw.keys()) this.set(code, 0);
      this._pressQueue.clear();
      this._resetMotion();
    };
    this._listen(target, 'blur', blur);
    this._listen(target, 'focus', () => { this._focused = true; });
    this._listen(doc, 'visibilitychange', () => {
      if (doc.hidden) blur();
      else this._focused = true;
    });
    if (!element) return;
    const prefix = target?.PointerEvent || globalThis.PointerEvent ? 'pointer' : 'mouse';
    const pointer = this._pendingPointer;
    const track = (event, movement) => {
      const rect = element.getBoundingClientRect?.();
      const x = event.clientX - (rect?.left ?? 0);
      const y = event.clientY - (rect?.top ?? 0);
      if (movement && doc?.pointerLockElement === element) {
        pointer.dx += event.movementX || 0;
        pointer.dy += event.movementY || 0;
      } else if (movement && this._hasPosition) {
        pointer.dx += x - pointer.x;
        pointer.dy += y - pointer.y;
      }
      pointer.x = x;
      pointer.y = y;
      pointer.pressure = event.pressure ?? (this._mouse.size ? 1 : 0);
      this._hasPosition = true;
    };
    const owns = event => event.isPrimary !== false &&
      (this._pointerId === null || this._pointerId === event.pointerId);
    this._listen(element, prefix + 'down', event => {
      if (!owns(event)) return;
      const code = 'Mouse' + event.button;
      prevent(event, code);
      this._mouse.add(code);
      this.set(code, 1);
      track(event, false);
      if (event.pointerId != null) {
        this._pointerId = event.pointerId;
        this._capture = element;
        try { element.setPointerCapture?.(event.pointerId); } catch { /* detached element */ }
      }
    });
    this._listen(element, prefix + 'move', event => {
      if (owns(event)) track(event, true);
    });
    this._listen(element, prefix + 'leave', () => {
      if (!this._mouse.size) this._hasPosition = false;
    });
    const release = event => {
      const code = 'Mouse' + event.button;
      if (!owns(event) || !this._mouse.delete(code)) return;
      this.set(code, 0);
      track(event, true);
      if (!this._mouse.size) this._releaseCapture();
    };
    this._listen(element, prefix + 'up', release);
    if (target !== element) {
      this._listen(target, prefix + 'up', release);
      this._listen(target, prefix + 'move', event => {
        if (this._mouse.size && event.target !== element &&
            !element.contains?.(event.target) && owns(event)) track(event, true);
      });
    }
    const cancel = event => {
      if (event.pointerId === this._pointerId) this._releaseCapture();
    };
    this._listen(element, 'pointercancel', cancel);
    this._listen(element, 'lostpointercapture', cancel);
    this._listen(element, 'wheel', event => {
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? (element.clientHeight || 800) : 1;
      pointer.wheelX += event.deltaX * scale;
      pointer.wheelY += event.deltaY * scale;
      if (event.deltaY) {
        const code = event.deltaY > 0 ? 'WheelDown' : 'WheelUp';
        prevent(event, code);
        this.set(code, 1).set(code, 0);
      }
    }, { passive: !preventDefault });
  }

  _releaseCapture() {
    const element = this._capture, id = this._pointerId;
    this._capture = this._pointerId = null;
    for (const code of this._mouse) this.set(code, 0);
    this._mouse.clear();
    this._pendingPointer.pressure = 0;
    try { element?.releasePointerCapture?.(id); } catch { /* already released by browser */ }
  }

  _resetMotion() {
    const p = this._pendingPointer;
    p.dx = p.dy = p.wheelX = p.wheelY = 0;
  }

  _pollPad() {
    let pad;
    if (this.gamepad >= 0 && this._focused) {
      try {
        pad = this._getGamepads()?.[this.gamepad];
        if (pad?.connected === false) pad = null;
      } catch {
        // Browser permissions can prohibit Gamepad API access in embedded pages.
      }
    }
    const buttons = pad?.buttons, axes = pad?.axes;
    const keys = this._buttonCodes, dirs = this._axisCodes;
    const buttonCount = Math.max(buttons?.length ?? 0, keys.length);
    const axisCount = Math.max(axes?.length ?? 0, dirs.length);
    for (let i = 0; i < buttonCount; i++) {
      const button = buttons?.[i];
      const code = keys[i] ?? (keys[i] = 'Pad' + i);
      this.set(code, button?.value ?? button?.pressed ?? 0);
    }
    for (let i = 0; i < axisCount; i++) {
      const code = dirs[i] ?? (dirs[i] = ['PadAxis' + i + '-', 'PadAxis' + i + '+']);
      const x = axes?.[i] ?? 0;
      const magnitude = Math.max(0, Math.abs(x) - this.deadzone) / (1 - this.deadzone);
      this.set(code[0], x < 0 ? magnitude : 0);
      this.set(code[1], x > 0 ? magnitude : 0);
    }
  }

  poll(frame) {
    if (this.disposed) throw new Error('Input disposed');
    if (frame !== undefined) {
      this._values = new Map(frame.values);
      this._pressed = new Set(frame.pressed);
      this._released = new Set(frame.released);
      for (const field of pointerFields) this.pointer[field] = frame.pointer[field];
      this._dirty = true;
      return this;
    }
    if (this._getGamepads) this._pollPad();
    const oldPress = this._pressed, oldRelease = this._released;
    this._pressed = this._pressQueue;
    this._released = this._releaseQueue;
    this._pressQueue = oldPress;
    this._releaseQueue = oldRelease;
    oldPress.clear();
    oldRelease.clear();
    if (this._dirty) {
      this._values.clear();
      for (const [name, value] of this._live) this._values.set(name, value);
      this._dirty = false;
    }
    Object.assign(this.pointer, this._pendingPointer);
    this._resetMotion();
    return this;
  }

  snapshot() {
    return {
      values: Array.from(this._values),
      pressed: Array.from(this._pressed),
      released: Array.from(this._released),
      pointer: { ...this.pointer },
    };
  }

  reset() {
    this._releaseCapture();
    this._hasPosition = false;
    for (const state of [this._raw, this._live, this._values, this._pressQueue,
      this._releaseQueue, this._pressed, this._released]) state.clear();
    Object.assign(this.pointer, makePointer());
    Object.assign(this._pendingPointer, makePointer());
    this._dirty = false;
    return this;
  }

  dispose() {
    if (this.disposed) return;
    for (const remove of this._cleanup) remove();
    this._cleanup.length = 0;
    this.reset();
    this._bindings.clear();
    this._actions.clear();
    this._getGamepads = null;
    this.disposed = true;
  }
}
