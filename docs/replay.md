# Replay4 输入录制与回放

录制以固定模拟步为单位，保留动作强度、按下与释放边沿、指针坐标与增量、滚轮和压力。连续相同的样本共享一份数据。场景、渲染器、DOM 和真实手柄都不参与回放文件的解析。

## 最短示例

在项目根目录的 ES 模块中运行。此处用虚拟按键模拟沿第四轴连续推进一秒。

```js
import { GameLoop, Input, Replay4 } from './engine/index.js'

const live = new Input({ target: null, bindings: { forward: 'KeyE' } })
const tape = new Replay4({ hz: 120, seed: 42 })
live.set('KeyE', 1)
new GameLoop({
  hz: tape.hz,
  update() { tape.record(live.poll()) },
}).step(120)

const playback = Replay4.fromJSON(JSON.stringify(tape))
const input = new Input({ target: null })
let w = 0
const loop = playback.createLoop(input, dt => {
  w += input.value('forward') * dt
})
loop.step(playback.length)
console.log(w.toFixed(3), playback.runCount) // 1.000 2
```

第一步含有按下边沿，后续 119 步只有持续按住的状态，因此合并为两段。实际游戏中应在每次固定更新开始时调用一次 `input.poll()`，随后用 `tape.record(input)` 记录这个样本，再读取同一份输入更新世界。

## 播放方式

- `new Replay4({ hz = 120, seed = 0 })` 指定固定步频及 32 位无符号随机种子。需要随机流时，录制与播放两侧都用 `new Random(tape.seed)` 初始化。
- `tape.record(input)` 追加已采样的一步并返回自身。它不会调用第二次 `poll()`，不会移动读游标。
- `tape.play(input)` 把下一步输入发布到指定的 `Input`，成功返回 `true`。到达末尾返回 `false` 并保留最后一个样本。播放时不要再调用一次 `input.poll()`。
- `tape.createLoop(input, update, render?)` 返回一个使用录像步频的 `GameLoop`。每步先发布输入，再调用 `update(dt, tick)`。可调用 `start()` 按墙钟播放，也可调用 `step(n)` 无头执行。末帧超出录像的部分不会执行更新，自动播放在末尾暂停。
- `tape.seek(tick = 0)` 用二分查找移动游标，允许定位到末尾。它只改变读取位置。回到某个游戏时刻需要同时恢复相应世界状态，或从初始状态重新模拟到该步。跳转后建议重新创建播放循环。
- `length` 是总步数，`position` 是下一步索引，`runCount` 是压缩段数，`done` 表示已读完。完整时长为 `length / hz` 秒。每个录像实例只有一个读游标，并发播放时应通过 `Replay4.fromJSON(tape.toJSON())` 创建独立实例。

### 接入已有循环

```js
const playback = Replay4.fromJSON(savedText)
const controls = new Input({ target: null })
const loop = new GameLoop({
  hz: playback.hz,
  update(dt) {
    if (playback.play(controls)) {
      game.update(dt, {
        x: controls.axis('left', 'right'),
        y: controls.axis('down', 'up'),
        shift: Number(controls.pressed('forward')) - Number(controls.pressed('back')),
      })
    }
  },
})
loop.step(playback.length)
```

其中 `game` 需要从与录制时相同的状态启动。录像中包含绑定后的动作名称，因此播放端无需重复配置按键映射。依赖游戏时间的逻辑应使用固定步或步数。系统绝对时间、网络响应与未记录的随机源可能导致重放偏离。

## 文件格式与边界

`toJSON()` 返回独立的普通对象，根字段为 `version`、`hz`、`seed`、`runs`。每一段包含正整数 `count` 和一个 `Input.snapshot()` 样本 `frame`。版本 1 文件不保存播放游标，恢复后从第 0 步开始。相邻等价段会在加载时合并，全程不按帧展开整段数据。

`Replay4.fromJSON(textOrObject)` 对版本、字段、步频、种子、段长度、输入代码唯一性、动作强度和指针数值进行校验。步频允许 1 到 1000 Hz，总时长最多 4,320,000 步，最多 90,000 段。字符串上限为 16,777,216 个 UTF-16 码元，写入还预留少量字段开销。单个样本的值、按下和松开列表各最多 256 项，名称上限为 128 个码元。达到限制会抛出异常，长时间连续录制应按片段保存。

## 端到端校验

```sh
node --test tests/replay.test.js
```

测试包含 `Runner4` 的一次 54 秒完整飞行。录制共 6,480 步，收集全部 40 枚晶体并满血通关。经 JSON 往返后，以 30 Hz 和 144 Hz 交替提供显示帧时长，逐项核对事件、分数、终点位置，以及定期采样的四维位置和速度。测试还验证长段跳转、边沿保留、末帧截断和异常文件拒绝。
