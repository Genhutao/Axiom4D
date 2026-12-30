import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../engine/input.js';
import { GameLoop, Random } from '../engine/runtime.js';

class Surface {
  constructor() {
    this.listeners = new Map();
    this.captured = new Set();
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type);
    list?.delete(fn);
    if (!list?.size) this.listeners.delete(type);
  }
  getBoundingClientRect() { return { left: 10, top: 20 }; }
  setPointerCapture(id) { this.captured.add(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  emit(type, props = {}) {
    const event = { target: this, preventDefault() { this.defaultPrevented = true; }, ...props };
    for (const fn of this.listeners.get(type) ?? []) fn(event);
    return !!event.defaultPrevented;
  }
}

function browser(options) {
  const target = new Surface();
  const element = new Surface();
  const doc = element.ownerDocument = target.document = new Surface();
  target.PointerEvent = class {};
  const input = new Input({ target, element, ...options });
  return { target, element, doc, input };
}

test('Input publishes one sample per tick and preserves taps between ticks', () => {
  const input = new Input({ target: null, bindings: { jump: 'Space' } });
  input.set('Space', true).set('Space', false);
  assert.equal(input.pressed('jump'), false);
  input.poll();
  assert.equal(input.pressed('jump'), true);
  assert.equal(input.released('jump'), true);
  assert.equal(input.down('jump'), false);
  input.set('Space', 1);
  assert.equal(input.down('jump'), false);
  input.poll();
  assert.equal(input.pressed('jump'), true);
  assert.equal(input.released('jump'), false);
  input.poll();
  assert.equal(input.pressed('jump'), false);
  assert.equal(input.down('jump'), true);
  assert.equal(input.down('Space'), true);
});

test('Input merges aliases by strength, supports rebinding and direct virtual controls', () => {
  const input = new Input({ target: null, bindings: {
    left: ['KeyA', 'ArrowLeft'], right: 'KeyD', bonus: 'KeyA',
  } });
  input.set('KeyA', 0.5).set('ArrowLeft', 1).set('KeyD', 0.25).poll();
  assert.equal(input.axis('left', 'right'), -0.75);
  assert.equal(input.value('bonus'), 0.5);
  input.set('ArrowLeft', 0).poll();
  assert.equal(input.released('left'), false);
  assert.equal(input.value('left'), 0.5);
  input.bind('left', 'ArrowLeft').poll();
  assert.equal(input.released('left'), true);
  input.set('left', 2).poll();
  assert.equal(input.value('left'), 1);
  input.set('left', -1).poll();
  assert.equal(input.value('left'), 0);
  input.bind('left', ['KeyA', 'KeyA']).bind('left', []).poll();
  assert.equal(input.down('left'), false);
  input.reset();
  assert.equal(input.down('KeyA'), false);
});

test('DOM keyboard ignores editing, repeated and IME input, and only cancels mapped actions', () => {
  const { target, input } = browser({ bindings: { jump: 'Space' }, preventDefault: true });
  assert.equal(target.emit('keydown', { code: 'Space', target: { tagName: 'INPUT' } }), false);
  target.emit('keydown', { code: 'Space', isComposing: true });
  target.emit('keydown', { code: 'Space', repeat: true });
  assert.equal(target.emit('keydown', { code: 'KeyG' }), false);
  input.poll();
  assert.equal(input.down('jump'), false);
  assert.equal(target.emit('keydown', { code: 'Space' }), true);
  input.poll();
  assert.equal(input.pressed('jump'), true);
  target.emit('keydown', { code: 'Space', repeat: true });
  input.poll();
  assert.equal(input.pressed('jump'), false);
  assert.equal(target.emit('keyup', { code: 'Space', target: { isContentEditable: true } }), false);
  input.poll();
  assert.equal(input.released('jump'), true);
  assert.equal(target.emit('keydown', { code: 'Space', ctrlKey: true }), false);
  target.emit('blur');
  input.poll();
  assert.equal(input.down('jump'), false);
  assert.equal(input.down('KeyG'), false);
});

test('Pointer samples use local CSS coordinates, support capture, drag, cancellation and pointer lock', () => {
  const { target, element, doc, input } = browser({ bindings: { fire: 'Mouse0' } });
  const first = { pointerId: 7, button: 0, clientX: 30, clientY: 50 };
  element.emit('pointerdown', first);
  assert.ok(element.captured.has(7));
  element.emit('pointermove', { ...first, clientX: 50, clientY: 100, pressure: 0.6 });
  element.emit('pointermove', { ...first, pointerId: 8, clientX: 999 });
  input.poll();
  assert.deepEqual(input.pointer, {
    x: 40, y: 80, dx: 20, dy: 50, wheelX: 0, wheelY: 0, pressure: 0.6,
  });
  assert.equal(input.pressed('fire'), true);
  input.poll();
  assert.equal(input.pointer.dx, 0);
  assert.equal(input.pointer.dy, 0);
  target.emit('pointerup', first);
  input.poll();
  assert.equal(input.released('fire'), true);
  assert.equal(element.captured.size, 0);
  element.emit('pointerdown', first);
  element.emit('pointercancel', first);
  input.poll();
  assert.equal(input.down('fire'), false);
  doc.pointerLockElement = element;
  element.emit('pointermove', { ...first, movementX: -6, movementY: 7 });
  input.poll();
  assert.equal(input.pointer.dx, -6);
  assert.equal(input.pointer.dy, 7);
});

test('Mouse fallback and wheel handle releases outside the canvas and reset deltas', () => {
  const target = new Surface(), element = new Surface();
  const input = new Input({ target, element, bindings: { in: 'WheelUp' }, preventDefault: true });
  const click = { button: 2, clientX: 5, clientY: 12 };
  element.emit('mousedown', click);
  input.poll();
  assert.equal(input.down('Mouse2'), true);
  target.emit('mouseup', click);
  const wheel = { deltaX: 1, deltaY: -2, deltaMode: 1 };
  assert.equal(element.emit('wheel', wheel), true);
  input.poll();
  assert.equal(input.released('Mouse2'), true);
  assert.equal(input.pressed('in'), true);
  assert.equal(input.pointer.wheelY, -32);
  assert.equal(input.pointer.wheelX, 16);
  input.poll();
  assert.equal(input.pointer.wheelY, 0);
});

test('Gamepads have rescaled signed axes, hotplug, focus handling and permission fallback', () => {
  let pad = { buttons: [{ pressed: true }, { value: 0.6 }], axes: [-0.6, 0.1] };
  let denied = false;
  const { input, doc } = browser({
    bindings: { fire: 'Pad0', left: 'PadAxis0-', right: 'PadAxis0+' },
    deadzone: 0.2,
    getGamepads() { if (denied) throw new Error('blocked'); return [pad]; },
  });
  input.poll();
  assert.equal(input.pressed('fire'), true);
  assert.equal(input.value('Pad1'), 0.6);
  assert.ok(Math.abs(input.axis('left', 'right') + 0.5) < 1e-9);
  assert.equal(input.value('PadAxis1+'), 0);
  pad.axes[0] = 1;
  input.poll();
  assert.equal(input.released('left'), true);
  assert.equal(input.pressed('right'), true);
  assert.equal(input.axis('left', 'right'), 1);
  doc.hidden = true;
  doc.emit('visibilitychange');
  input.poll();
  assert.equal(input.down('fire'), false);
  doc.hidden = false;
  doc.emit('visibilitychange');
  input.poll();
  assert.equal(input.pressed('fire'), true);
  denied = true;
  input.poll();
  assert.equal(input.released('fire'), true);
  denied = false;
  pad = { buttons: [{ value: 1 }], axes: [] };
  input.poll();
  assert.equal(input.down('fire'), true);
  assert.equal(input.down('Pad1'), false);
  pad = null;
  input.poll();
  assert.equal(input.down('fire'), false);
});

test('Input releases every listener, captured pointer and state on repeated disposal', () => {
  const { input, element, target, doc } = browser();
  element.emit('pointerdown', { button: 0, pointerId: 11, clientX: 5, clientY: 25 });
  target.emit('keydown', { code: 'KeyD' });
  input.poll();
  input.dispose();
  input.dispose();
  assert.equal(element.captured.size, 0);
  assert.equal(element.listeners.size + target.listeners.size + doc.listeners.size, 0);
  assert.equal(input.down('KeyD'), false);
  assert.equal(input.down('Mouse0'), false);
  assert.throws(() => input.poll(), /disposed/);
});

test('JSON input recordings replay a fixed-step four-dimensional simulation exactly', () => {
  const random = new Random(7);
  const frames = [];
  const input = new Input({ target: null });
  for (const name of 'xyzw') {
    input.bind(name + '-', 'Key' + name);
    input.bind(name + '+', 'Arrow' + name);
  }
  function simulate(source, feed) {
    const position = [0, 0, 0, 0];
    const loop = new GameLoop({
      update(dt, tick) {
        feed(tick);
        for (let d = 0; d < 4; d++) {
          const name = 'xyzw'[d];
          position[d] += source.axis(name + '-', name + '+') * dt;
          if (source.pressed(name + '+')) position[d] += 0.01;
          if (source.released(name + '-')) position[d] -= 0.01;
        }
      },
    });
    loop.step(1000);
    return position;
  }
  const result = simulate(input, () => {
    const name = 'xyzw'[random.int(4)];
    input.set((random.int(2) ? 'Key' : 'Arrow') + name, random.int(2) ? random.next() : 0);
    frames.push(input.poll().snapshot());
  });
  const recorded = JSON.parse(JSON.stringify(frames));
  const replay = new Input({ target: null });
  assert.deepEqual(simulate(replay, tick => replay.poll(recorded[tick])), result);
  replay.poll();
  assert.equal(replay.snapshot().values.length, 0);
});
