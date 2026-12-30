# 固定步进、实体与输入

以下示例可直接用于浏览器模块脚本。页面需要有一个画布。按 Q、E 沿第四轴移动，松开时停止。游戏循环以每秒 120 步模拟，渲染可跟随显示器刷新率。

```js
import { GameLoop, Input, Scene, Camera4, Renderer4, tesseract } from './engine/index.js'

const canvas = document.querySelector('canvas')
const renderer = new Renderer4(canvas)
const camera = new Camera4({ yaw: 0.35, pitch: -0.2 })
const mesh = tesseract(0.55)
const scene = new Scene()
const input = new Input({
  element: canvas,
  bindings: { back: ['KeyQ', 'PadAxis0-'], forward: ['KeyE', 'PadAxis0+'] },
})
const player = scene.create({ position: new Float64Array(4), previous: new Float64Array(4) })
const moving = scene.view('position', 'previous')
const display = new Float64Array(4)
scene.addSystem((world, dt) => {
  input.poll()
  moving.each((id, p, last) => {
    last.set(p)
    p[3] = Math.max(-2, Math.min(2, p[3] + input.axis('back', 'forward') * dt))
  })
})
const loop = new GameLoop({
  update(dt, tick) { scene.update(dt, tick) },
  render(alpha) {
    const p = scene.get(player, 'position')
    const last = scene.get(player, 'previous')
    for (let i = 0; i < 4; i++) display[i] = last[i] + (p[i] - last[i]) * alpha
    renderer.begin(camera).mesh(mesh, { position: display }).end()
  },
})
loop.start()

function teardown() {
  loop.dispose()
  input.dispose()
  scene.dispose()
  renderer.dispose()
}
```

## 时间与生命周期

| API | 行为 |
| --- | --- |
| `new GameLoop({ hz, maxSteps, maxFrame, update, render })` | 默认 120 Hz、单帧最多 8 步、截断到 0.25 秒 |
| `start()` | 请求下一帧。首帧以 0 秒渲染，重复调用不会产生多个循环 |
| `pause()`、`resume()` | 停止并恢复自动调度，保留插值余量。隐藏页面时自动暂停调度，恢复时忽略隐藏期间的时长 |
| `stop()` | 停止调度并清空余量，保留已完成的步数。再次调用 `start()` 可继续 |
| `advance(seconds)` | 手动处理一个显示帧。运行有限次固定更新，再调用一次渲染，返回实际步数 |
| `step(count = 1)` | 手动执行指定步数，跳过显示帧限额和渲染。适用于回放、单步调试与无头运行 |
| `dispose()` | 解绑调度与可见性监听器，允许重复调用 |

所有时长以秒为单位。`update(dt, tick)` 中的 `tick` 从 0 开始。`render(alpha, frameDt)` 中的 `alpha` 位于 [0, 1)，供前后两个状态插值，`frameDt` 是截断后的帧时长。超出限额的整步时间计入 `loop.droppedTime`。可读取 `running`、`paused`、`tick`、`time` 和 `dt`。手动推进时建议先暂停自动调度，以免同一时段重复推进。若更新回调主动停止循环，当前批次也会中止。

浏览器优先使用 `requestAnimationFrame`，无此接口时回退到定时器。构造函数还接收 `requestFrame(fn)`、`cancelFrame(id)`、`visibility`，可注入带毫秒时间戳的自定义时钟，或传 `visibility: null` 关闭页面监听。

## 实体和组件

- `scene.create({ position, velocity })` 返回场景内单调递增的数值 ID。组件值可为对象、数值或类型化数组。`scene.size` 表示当前实体数。
- `has(id)` 检测实体，`has(id, name)` 检测组件。`get(id, name)` 读取组件，缺失时返回 `undefined`。`set(id, name, value)` 添加或替换，`remove(id, name)` 删除组件，`destroy(id)` 删除实体，`clear()` 删除全部实体并保留系统。
- `scene.each(['position', 'velocity'], (id, p, v) => ...)` 只访问同时含有这两个组件的实体，返回访问数量。传入 `[]` 可遍历所有实体。热点路径建议复用 `scene.view('position', 'velocity')` 及其 `each(fn)`。
- 组件组合相同的实体存放在同一张密集表中。移除时用末行填补空位，遍历顺序可能改变。请用 ID 引用实体。
- 在遍历中直接改动组件对象或数组会即时生效。对场景调用创建、设置、删除和清空会排队，最外层遍历结束时依次提交，包括回调抛出异常的情况。排队期间修改操作返回成功仅代表已接收，创建的新实体在提交后才可读取。
- `addSystem(fn, order = 0)` 注册 `fn(scene, dt, tick)`，也接收 `{ start(scene), update(scene, dt, tick), stop(scene) }`。按 `order` 升序执行，同级保留注册顺序。注册时调用可选的 `start`，返回注销函数。正在执行更新时新增系统下步才运行，注销立即生效。
- `scene.update(dt, tick = scene.tick)` 执行一次系统更新。`scene.dispose()` 按逆序关闭系统、释放实体和查询缓存。请在遍历结束后调用。

## 输入采样

每个固定步开头调用一次 `input.poll()`。同一步内读到的输入保持不变。若按下与松开发生在两次采样之间，下一步仍会同时收到两个边沿。可查询动作名，也可直接查询原始按键代码。

| 接口 | 用法 |
| --- | --- |
| `bind(name, codeOrArray)` | 替换绑定，传空数组解除。多个来源按最大强度合并 |
| `set(code, value)` | 为下一步注入布尔值或 [0, 1] 的强度，适用于虚拟按键 |
| `pressed(name)`、`released(name)` | 该步内发生按下、释放 |
| `down(name)`、`value(name)` | 是否有正强度，及相应数值 |
| `axis(negative, positive)` | 正方向强度减负方向强度 |
| `pointer` | 相对元素左上角的 CSS 像素 `x/y`、本步增量 `dx/dy`、滚轮 `wheelX/wheelY` 与 `pressure` |
| `reset()`、`dispose()` | 前者清空状态并保留绑定，后者同时释放事件监听、指针捕获与手柄引用 |

键盘使用 `KeyboardEvent.code`，例如 `KeyW`、`ArrowLeft`、`Space`。指针使用 `Mouse0`、`Mouse1`、`Mouse2`，主触摸点也可触发 `Mouse0`。滚轮动作用 `pressed('WheelUp')` 或 `pressed('WheelDown')`。画布手势可配合 CSS 的 `touch-action: none`。默认不会阻止浏览器行为，开启 `preventDefault: true` 后仅处理有绑定的常规键和指针事件。

手柄按钮从 `Pad0` 开始，摇杆使用 `PadAxis0-` 和 `PadAxis0+` 等方向码。选项 `gamepad` 指定手柄索引，默认 0，传 -1 禁用。摇杆死区 `deadzone` 默认为 0.15，剩余行程线性映射到 [0, 1]。浏览器拒绝访问手柄或设备断开时会释放相应输入。无头模式使用 `new Input({ target: null })`。

## 录制与回放

```js
import { Input, Random, GameLoop } from './engine/index.js'

const tape = []
const input = new Input({ target: null, bindings: { jump: 'Space' } })
const rng = new Random(42)
const seed = rng.state
input.set('Space', true)
input.poll()
tape.push(input.snapshot())

const replay = new Input({ target: null })
const restored = new Random(seed)
const loop = new GameLoop({
  update(dt, tick) {
    replay.poll(tape[tick])
    if (replay.pressed('jump')) console.log(restored.range(1, 2))
  },
})
loop.step(tape.length)
```

`snapshot()` 产生独立、可 JSON 序列化的当前步样本。每个固定步录一份，回放时按原顺序喂给独立的 `Input`。随机流提供 `next()`、`nextU32()`、`range(min, max)` 和 `int(limit)`，上界均不包含在内。用 `new Random(savedState)` 从存档恢复。重放还要求相同初始状态、固定步长、系统顺序和随机数调用顺序。跨平台浮点运算可能存在微小差别。

## 验证

```sh
node --test tests/runtime.test.js tests/input.test.js
node bench/runtime.js
```

基准预热后对 16,384 个实体进行四维位置积分，覆盖四类组件组合、固定步调度和输入采样。输出每批 20 步的平均单步耗时分位数，最后验证 W 轴总位移。该数字不包含碰撞检测、渲染与浏览器事件派发。
