# 四维空间音效

`AudioBus4` 使用 Web Audio。导入模块、创建总线、解码和启用总线均不会直接发声。首次创建或恢复音频上下文需要用户主动操作。没有 Web Audio 的浏览器和 Node.js 仍可使用纯计算函数 `spatialMix4`。播放失败不会阻断游戏更新。

## 接入游戏

将按钮放在页面中，例如 `<button id="sound" aria-pressed="false">开启音效</button>`。下面的模块脚本使用项目根目录作为相对路径起点。

```js
import { AudioBus4 } from './engine/index.js'

const audio = new AudioBus4({ volume: 0.4, range: 4, wScale: 2 })
const button = document.querySelector('#sound')
button.disabled = !audio.available
button.addEventListener('click', async () => {
  if (audio.enabled) {
    audio.setMuted(true)
  } else if (!await audio.enable()) {
    button.textContent = '音效不可用，点按重试'
    return
  }
  button.setAttribute('aria-pressed', String(audio.enabled))
  button.textContent = audio.enabled ? '关闭音效' : '开启音效'
})

function updateSound(player, events) {
  audio.setListener(player.position)
  for (const event of events) audio.effect(event.type, event.position)
}
```

在点击或键盘事件处理函数内直接调用 `enable()`，应将文件读取等异步操作放在它之后，避免浏览器的瞬时用户激活过期。浏览器提供 `navigator.userActivation` 时总线会检查激活标志。其他环境依靠宿主的自动播放策略。启用时不会补播先前的事件。

每次物理更新后把最新玩家位置和本次事件传给 `updateSound`，同一批事件只提交一次。切换场景可调用 `audio.stopAll()`。永久销毁场景且无需复用总线时调用 `await audio.dispose()`。

## 空间模型

`spatialMix4(source, listener, right=[1,0,0,0], range=4, wScale=2)` 返回线性增益 `gain` 和双声道声像 `pan`。所有位置、方向均为四个有限分量。设 Δ 为声源位置减去听者位置，则

```text
d²   = Δx² + Δy² + Δz² + (wScale × Δw)²
gain = 1 / (1 + d² / range²)
pan  = clamp(dot(Δ, normalize(right)) / max(length(Δ), 0.1 × range), -1, 1)
```

在默认参数下，沿 X 相距 4 个单位与沿 W 相距 2 个单位的增益均为 0.5。W 权重只影响距离衰减。声像由真实四维方向在听者右轴上的分量决定。接近听者时声像平滑回到中间，避免穿越原点时左右突跳。将右轴设为 `[0,0,0,1]` 可听到 W 正方向的音效偏右。若相机具有正交世界到视图矩阵 M，使用列主序矩阵的第一行 `[M[0], M[4], M[8], M[12]]` 作为右轴。

这是四维距离模型与双声道声像的组合。它不模拟房间混响、遮挡、头部传递函数或多普勒效应。宿主缺少立体声声像节点时仍可使用距离衰减。

## 播放缓冲区

页面可以用文件选择器向已启用的总线提供音频。示例中的 `file` 是用户选择的本地 `File` 对象。具体可解码格式取决于浏览器。

```js
async function playLocal(file, position) {
  if (!audio.enabled) return null
  const buffer = await audio.decode(await file.arrayBuffer())
  if (!buffer) return null
  return audio.play(buffer, position, { volume: 0.55, rate: 1, loop: false })
}
```

`decode(bytes)` 复制输入的 `ArrayBuffer`，避免浏览器解码时分离调用者的原缓冲区。解码失败、尚未获准启用或已释放时返回 `null`。可复用解码后的 `AudioBuffer`。省略播放位置时音效直接送往总线，默认居中，不随听者距离衰减。

| 调用 | 行为 |
| --- | --- |
| `new AudioBus4({ volume, range, wScale, maxVoices, context })` | 默认主音量 0.45、距离参数 4、W 权重 2、并发上限 24。可注入应用持有的 `AudioContext` |
| `available`、`enabled`、`muted` | 分别表示上下文可用性、当前是否可播放及静音状态。宿主暂停时 `enabled` 会变为 `false` |
| `enable()` | 从用户手势中创建或恢复上下文，异步返回成功与否 |
| `setMuted(true)` | 立即停止全部声源，取消尚在等待的启用请求 |
| `setMuted(false)` | 仅对已获准且仍在运行的上下文解除静音。恢复被浏览器暂停的上下文请再次主动调用 `enable()` |
| `setVolume(value)`、`volume` | 设置、读取 0 到 1 之间的主音量 |
| `setListener(position, right?)` | 复制听者位置，可更新非零右轴。省略方向时保留旧值 |
| `play(buffer, position?, options?)` | 播放 `AudioBuffer`，每次独立设置音量、正播放速率和循环标志，返回声源句柄或 `null` |
| `effect(name, position?)` | 播放短反馈，未识别的事件返回 `null` |
| `activeVoices`、`stopAll()` | 获取活动声源数、停止所有声源。超过并发上限时先淘汰最早的声源 |
| `dispose()` | 释放节点与缓存。只关闭总线自行创建的上下文，可重复调用 |

声源句柄提供 `setPosition(position)`、`stop()` 和 `ended`。位置按值复制，移动中的声源需主动更新坐标。停止和自然结束都会断开相关节点。结束后的句柄可安全重复停止。

## 内置反馈及测试

内置的 `pickup`、`hit` 和 `shift` 分别生成约 95、180 和 160 毫秒的拾取、碰撞及切层反馈。它们由具有独立包络和滤波器的确定性噪声生成，按设备采样率在首次触发时缓存，不读取外部资源。保持主音量余量，避免多个声源同时播放时叠加过载。

运行 `node --test tests/audio.test.js` 可验证四维衰减、左右声像、激活与静音竞态、解码兼容性、声源回收和音量边界。测试使用内存中的音频节点模型，无需扬声器。
