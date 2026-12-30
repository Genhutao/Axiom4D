import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameLoop, Random, Scene } from '../engine/runtime.js';

function close(a, b) {
  assert.ok(Math.abs(a - b) <= 1e-9, a + ' != ' + b);
}

function scheduler() {
  let id = 0;
  const pending = new Map();
  const visibility = new EventTarget();
  return {
    visibility,
    pending,
    requestFrame(fn) { pending.set(id, fn); return id++; },
    cancelFrame(key) { pending.delete(key); },
    frame(t) {
      assert.equal(pending.size, 1);
      const [key, run] = pending.entries().next().value;
      pending.delete(key);
      run(t);
    },
    hide(hidden) {
      visibility.hidden = hidden;
      visibility.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('GameLoop uses fixed seconds, zero-based ticks and fractional interpolation', () => {
  const ticks = [];
  const frames = [];
  const loop = new GameLoop({
    hz: 100,
    update: (dt, tick) => ticks.push([dt, tick]),
    render: (alpha, dt) => frames.push([alpha, dt]),
  });
  assert.equal(loop.advance(0.005), 0);
  assert.equal(loop.advance(0.02), 2);
  assert.deepEqual(ticks, [[0.01, 0], [0.01, 1]]);
  assert.deepEqual(frames, [[0.5, 0.005], [0.5, 0.02]]);
  assert.equal(loop.step(3).tick, 5);
  assert.equal(loop.time, 0.05);
  assert.equal(frames.length, 2);
  assert.equal(loop.advance(0.005), 1);
  assert.equal(loop.alpha, 0);
});

test('GameLoop gives the same simulation across 30, 60, 90 and 144 Hz displays', () => {
  for (const display of [30, 60, 90, 144]) {
    let position = 0;
    const loop = new GameLoop({ update(dt, tick) { position += dt * (tick + 1); } });
    for (let i = 0; i < display * 30; i++) loop.advance(1 / display);
    assert.equal(loop.tick, 3600);
    close(loop.alpha, 0);
    close(position, 3600 * 3601 / 240);
    assert.equal(loop.droppedTime, 0);
  }
});

test('GameLoop caps both frame duration and simulation steps, preserving fractional time', () => {
  const options = { hz: 100, maxSteps: 3, maxFrame: 0.125 };
  let rendered;
  const loop = new GameLoop({ ...options, render(alpha, dt) { rendered = [alpha, dt]; } });
  assert.equal(loop.advance(1), 3);
  assert.deepEqual(rendered, [0.5, 0.125]);
  close(loop.droppedTime, 0.965);
  assert.equal(loop.advance(0.005), 1);
  close(loop.time + loop.droppedTime, 1.005);
});

test('GameLoop suspends on hidden tabs, resumes without catch-up and cancels request ID zero', () => {
  const clock = scheduler();
  const loop = new GameLoop({ ...clock, hz: 100 });
  loop.start().start().pause();
  assert.equal(clock.pending.size, 0);
  assert.equal(loop.paused, true);
  loop.resume().resume();
  clock.frame(8);
  clock.frame(23);
  assert.equal(loop.tick, 1);
  close(loop.alpha, 0.5);
  clock.hide(true);
  assert.equal(clock.pending.size, 0);
  clock.hide(false);
  clock.frame(20000);
  assert.equal(loop.tick, 1);
  clock.frame(20005);
  assert.equal(loop.tick, 2);
  loop.stop().resume();
  assert.equal(loop.running, false);
  assert.equal(loop.alpha, 0);
  clock.hide(false);
  assert.equal(clock.pending.size, 0);
  loop.start().dispose();
  assert.equal(clock.pending.size, 0);
  loop.dispose();
  assert.throws(() => loop.step(), /disposed/);
  assert.throws(() => loop.start(), /disposed/);
});

test('GameLoop can pause inside update, rejects nesting and stops on a rendering exception', () => {
  const clock = scheduler();
  let renders = 0;
  const loop = new GameLoop({
    ...clock,
    update() {
      assert.throws(() => loop.step(), /Reentrant/);
      loop.pause();
    },
    render() { renders++; },
  });
  loop.start();
  clock.frame(0);
  clock.frame(40);
  assert.equal(loop.tick, 1);
  assert.equal(renders, 1);
  assert.equal(clock.pending.size, 0);
  loop.render = () => { throw new Error('renderer failed'); };
  loop.resume();
  assert.throws(() => clock.frame(60), /renderer failed/);
  assert.equal(loop.running, false);
  assert.equal(clock.pending.size, 0);
});

test('GameLoop rejects non-finite durations and invalid tick counts', () => {
  for (const options of [{ hz: 0 }, { hz: Infinity }, { maxSteps: 0 }, { maxFrame: NaN }, { maxFrame: '1' }]) {
    assert.throws(() => new GameLoop(options), RangeError);
  }
  const loop = new GameLoop();
  for (const bad of [NaN, -1, Infinity]) {
    assert.throws(() => loop.advance(bad), RangeError);
    assert.throws(() => loop.step(bad), RangeError);
  }
  assert.throws(() => loop.step(0.5), RangeError);
});

test('Random has a serializable deterministic state, supports seed zero and unbiased bounded integers', () => {
  const rng = new Random(42);
  assert.equal(rng.nextU32(), 2581720956);
  const clone = new Random(rng.state);
  for (let i = 0; i < 64; i++) assert.equal(rng.next(), clone.next());
  const zero = new Random(0);
  assert.notEqual(zero.nextU32(), 0);
  assert.equal(zero.int(1), 0);
  for (let i = 0; i < 2048; i++) {
    const j = zero.int(7);
    assert.ok(j >= 0 && j < 7);
    const k = zero.range(-2, 3);
    assert.ok(k >= -2 && k < 3);
  }
  for (const n of [0, -1, 1.5, 2 ** 32 + 1]) assert.throws(() => zero.int(n), RangeError);
});

test('Scene cached views follow new archetypes, migrations and dense row removal', () => {
  const scene = new Scene();
  const view = scene.view('velocity', 'position');
  assert.equal(view, scene.view('velocity', 'position'));
  const first = scene.create({ position: 1, velocity: 2 });
  const second = scene.create({ velocity: 20, position: 10 });
  const third = scene.create({ position: 100 });
  assert.equal(view.each(() => {}), 2);
  scene.set(first, 'player', true);
  scene.set(third, 'velocity', 200);
  scene.set(second, 'velocity', 21);
  const rows = new Map();
  assert.equal(view.each((id, v, p) => rows.set(id, [v, p])), 3);
  assert.deepEqual(rows.get(first), [2, 1]);
  assert.deepEqual(rows.get(second), [21, 10]);
  assert.deepEqual(rows.get(third), [200, 100]);
  assert.equal(scene.remove(first, 'velocity'), true);
  assert.equal(scene.remove(first, 'velocity'), false);
  assert.equal(scene.has(first), true);
  assert.equal(scene.has(first, 'velocity'), false);
  assert.equal(scene.destroy(second), true);
  assert.equal(scene.destroy(second), false);
  assert.equal(scene.get(second, 'position'), undefined);
  assert.equal(scene.set(second, 'position', 99), false);
  assert.equal(scene.get(third, 'position'), 100);
  assert.equal(view.each(() => {}), 1);
  scene.clear();
  assert.equal(scene.size, 0);
  const fourth = scene.create({ position: 17, velocity: 13 });
  assert.ok(fourth > third);
  assert.equal(view.each((id, v, p) => assert.deepEqual([id, v, p], [fourth, 13, 17])), 1);
});

test('Scene supports empty, wide and collision-resistant component signatures', () => {
  const scene = new Scene();
  scene.create();
  const id = scene.create({ a: 1, b: 2, c: 3, d: 4, e: 5 });
  scene.create({ 'a,b': 'combined', ['__proto__']: null, constructor: 42 });
  for (let i = 1; i <= 5; i++) {
    const names = ['a', 'b', 'c', 'd', 'e'].slice(0, i);
    assert.equal(scene.each(names, (...values) => {
      assert.deepEqual(values, [id, ...[1, 2, 3, 4, 5].slice(0, i)]);
    }), 1);
  }
  assert.equal(scene.each([], () => {}), 3);
  assert.equal(scene.each('a,b', (id, value) => {
    assert.equal(scene.get(id, '__proto__'), null);
    assert.equal(value, 'combined');
  }), 1);
});

test('Scene keeps dense rows aligned when a component getter throws', () => {
  const scene = new Scene();
  scene.create({ a: 1, b: 2 });
  assert.throws(() => scene.create({ a: 3, get b() { throw new Error('missing component'); } }), /missing/);
  const id = scene.create({ a: 5, b: 6 });
  assert.equal(scene.size, 2);
  assert.equal(scene.get(id, 'a'), 5);
  assert.equal(scene.get(id, 'b'), 6);
});

test('Scene defers mutations until the outermost query closes, including exceptions', () => {
  const scene = new Scene();
  for (let i = 0; i < 8; i++) scene.create({ age: i });
  const before = [], after = [];
  const view = scene.view('age');
  assert.equal(view.each((id, age) => {
    before.push(age);
    scene.destroy(id);
    const created = scene.create({ age: age + 10 });
    scene.set(created, 'ready', true);
    assert.equal(scene.has(created), false);
    assert.equal(scene.has(id), true);
    assert.equal(view.each(() => {}), 8);
  }), 8);
  assert.deepEqual(before, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(scene.each(['ready', 'age'], (_id, ready, age) => {
    assert.equal(ready, true);
    after.push(age);
  }), 8);
  assert.deepEqual(after, before.map(n => n + 10));
  assert.throws(() => view.each(() => {
    scene.clear();
    scene.create({ age: 100 });
    throw new Error('halt');
  }), /halt/);
  assert.equal(scene.size, 1);
  assert.equal(view.each((_id, age) => assert.equal(age, 100)), 1);
});

test('Scene systems are stable, ordered, detachable and disposed in reverse order', () => {
  const scene = new Scene();
  const log = [];
  const off = scene.addSystem({
    start() { log.push('start'); },
    update() { log.push('skipped'); },
    stop() { log.push('removed'); },
  }, 5);
  scene.addSystem({
    update(world, dt, tick) {
      assert.equal(dt, 0.125);
      assert.equal(world, scene);
      if (tick === 0) {
        assert.equal(off(), true);
        assert.equal(off(), false);
        world.addSystem({ update() { log.push('late'); }, stop() { log.push('last registered'); } });
      }
      log.push(tick);
    },
    stop() { log.push('first registered'); },
  });
  scene.addSystem(() => log.push('earliest'), -1);
  scene.update(0.125);
  scene.update(0.125);
  scene.dispose();
  scene.dispose();
  assert.deepEqual(log, ['start', 'earliest', 'removed', 0, 'earliest', 1, 'late',
    'last registered', 'first registered']);
  assert.throws(() => scene.create(), /disposed/);
  assert.throws(() => scene.update(0.125), /disposed/);
});

test('Scene disposal finishes cleanup even when a system fails to stop', () => {
  const scene = new Scene();
  let stopped = false;
  scene.create({ name: 'particle' });
  scene.addSystem({ update() {}, stop() { stopped = true; } });
  scene.addSystem({ update() {}, stop() { throw new Error('stop failure'); } });
  assert.throws(() => scene.dispose(), /stop failure/);
  assert.equal(stopped, true);
  assert.equal(scene.size, 0);
});

test('Scene matches an independent Map reference across randomized structural edits', () => {
  const scene = new Scene();
  const random = new Random(113);
  const model = new Map();
  const ids = [];
  const keys = ['x', 'y', 'z', 'w'];
  for (let i = 0; i < 5000; i++) {
    const op = random.int(6);
    const k = keys[random.int(4)];
    if (!ids.length || op === 0) {
      const id = scene.create({ [k]: i });
      ids.push(id);
      model.set(id, { [k]: i });
    } else {
      const index = random.int(ids.length);
      const id = ids[index];
      if (op === 1) {
        scene.destroy(id);
        ids.splice(index, 1);
        model.delete(id);
      } else if (op === 2) {
        scene.remove(id, k);
        delete model.get(id)[k];
      } else {
        scene.set(id, k, i);
        model.get(id)[k] = i;
      }
    }
    if (i % 41 === 0) {
      assert.equal(scene.size, model.size);
      const seen = new Set();
      scene.each([], id => {
        assert.equal(seen.has(id), false);
        seen.add(id);
        for (const key of keys) assert.equal(scene.get(id, key), model.get(id)[key]);
      });
      assert.equal(seen.size, model.size);
    }
  }
});
