# Stage4 四维场景

`Stage4` 把几何、六个旋转平面、组件系统、碰撞和相机连接到同一场景。可通过纯数据初始化，在无头进程中步进，也可在浏览器中显示与保存。打开 `examples/sandbox.html` 可试用多物体物理沙盒。

## 用 JSON 初始化

这个场景中，青色物体沿 W 轴飞向一道薄墙。墙体与物体在另外三轴上的中心一致。

```json
{
  "version": 1,
  "gravity": [0, 0, 0, 0],
  "camera": { "yaw": 0.4, "pitch": 0.2, "zoom": 0.75 },
  "objects": [
    {
      "id": "pilot",
      "mesh": "crossPolytope4",
      "scale": 0.3,
      "color": 6743790,
      "position": [0, 0, 0, -1],
      "spin": [0, 0, 0.8, 0, 0, 0],
      "body": { "velocity": [0, 0, 0, 2], "restitution": 1 }
    },
    {
      "id": "wall",
      "mesh": "box4",
      "halfExtents": [1.5, 1.5, 1.5, 0.05],
      "position": [0, 0, 0, 1],
      "faceOpacity": 0.02,
      "body": { "mass": 0 }
    }
  ]
}
```

将以上 JSON 存为变量 `config`，或将其文本交给 `Stage4.fromJSON`。下面的代码运行于带有画布的模块页面。

```js
import { GameLoop, Renderer4, Stage4 } from './engine/index.js'

const renderer = new Renderer4(document.querySelector('canvas'))
let stage = Stage4.fromJSON(config)
const loop = new GameLoop({
  update(dt) {
    for (const contact of stage.step(dt)) {
      console.log(contact.a.userData, contact.b.userData, contact.time)
    }
  },
  render(alpha) {
    stage.render(renderer, stage.camera, alpha)
  },
})
loop.start()

function save() { return JSON.stringify(stage) }
function restore(text) {
  const loaded = Stage4.fromJSON(text)
  stage.dispose()
  stage = loaded
}
```

先构造新场景再替换旧场景。若解析失败，原场景可继续运行。

## 场景对象

| 参数 | 说明 |
| --- | --- |
| `id` | 必填，场景内唯一的非空字符串，最长 96 个 UTF-16 码元 |
| `mesh` | `tesseract`（默认）、`box4`、`simplex4`、`crossPolytope4`、`cell24`、`cell120`、`cell600` |
| `position`、`previousPosition` | 当前位置和上一步位置，均按 X、Y、Z、W 排列。省略前一位置时与当前位置一致 |
| `rotation`、`previousRotation`、`spin` | 六个平面依次是 XY、XZ、XW、YZ、YW、ZW。角度单位弧度，速度单位弧度/秒。省略前一角度时与当前角度一致 |
| `scale`、`halfExtents` | 缩放为 0.0001 到 10000 的正数。仅 `box4` 允许指定四个局部半边长，缩放后得到显示尺寸 |
| `color`、`visible` | RGB 整数与显示开关。JavaScript 可使用十六进制，JSON 中使用十进制 |
| `opacity`、`lineOpacity`、`faceOpacity` | 整体、边、面的不透明度，范围为 0 到 1 |
| `lineWidth`、`pointSize`、`glow` | 线宽、点尺寸和泛光大小，单位为 CSS 像素 |
| `body` | 可选，缺省或 `null` 表示纯显示对象。传入 `{}` 启用默认碰撞体 |

超立方体与超盒默认使用轴对齐超盒碰撞体，其他网格默认使用四维球。可通过 `body.shape` 显式选择 `'box'`、`'sphere'` 或 `'obb'`。初始化时，碰撞尺寸根据网格和缩放推导。也可设置 `body.halfExtents` 或 `body.radius`，单位为世界坐标。

物理使用平移动力学。网格旋转独立于轴对齐碰撞体。运行时修改 `transform.scale` 只改变显示尺寸，需要同步改变碰撞体时请修改其 `radius` 或 `halfExtents`。其他参数见 [物理模块](./physics.md)。场景用对象 ID 填充 `body.userData`，可从接触记录反查对象。

### 让碰撞体随网格旋转

给超盒设置 `body.shape: 'obb'` 后，碰撞体会跟随对象的六个旋转角。下面的薄板初始绕 XW 平面转过 45°，此后每秒继续转动 0.5 弧度。

```js
const plate = stage.add({
  id: 'rotor', mesh: 'box4', halfExtents: [2, 0.6, 0.3, 0.05],
  rotation: [0, 0, Math.PI / 4, 0, 0, 0],
  spin: [0, 0, 0.5, 0, 0, 0],
  body: { shape: 'obb', mass: 0 }
})
stage.step(1 / 120)
const neighbors = stage.world.overlapOBB(plate.body.obb, { ignore: plate.body })
```

场景在载入时由 `rotation` 合成碰撞矩阵。每个逻辑步先执行系统，再按 `spin` 推进角度，用当前角度重新计算矩阵，最后执行平动物理。要在运行时改变朝向，请修改 `plate.transform.rotation` 或 `spin`。`body.matrix` 由场景管理，不接受 JSON 传入的自定义矩阵，也不会写入存档。插值渲染使用单独的显示矩阵，绘制上一帧姿态不会改变物理查询结果。

每步的线性扫掠使用该步更新后的固定朝向。快速旋转的细长物体可能在两个采样姿态之间穿过其他物体。可缩短固定步长以减小漏检概率。接触求解只更新平动速度，碰撞不会产生角冲量，也不会自动改变 `spin`。更多查询和限制参见 [四维定向超盒](./obb.md)。

## 编程接口

```js
const node = stage.add({ id: 'beacon', mesh: 'cell24', scale: 0.15, body: { sensor: true } })
node.transform.teleport([0, 1, 0, 1])
node.transform.spin[5] = 0.7
node.material.color = 0x66e6ee
node.body.applyImpulse([0, 0, 0, -2])

const movers = stage.scene.view('id', 'body')
const off = stage.scene.addSystem((scene, dt, tick) => {
  movers.each((entity, id, body) => {
    if (id === 'beacon' && tick % 120 === 0) body.applyForce([1, 0, 0, 0])
  })
})
```

- `stage.get(id)` 返回对象或 `undefined`，`stage.size` 返回对象数。用 `for (const node of stage)` 按创建顺序遍历。
- `stage.add(spec)` 返回新对象，`stage.remove(id)` 同时移除显示、组件与物理对象。请通过这两个接口增删场景成员。每个 `node.entity` 指向 `stage.scene` 的数值实体 ID，包含 `id`、`transform`、`geometry`、`material` 和可选的 `body` 组件。相同几何在本场景内共享，按只读数据使用。
- 物理对象的 `node.transform.position` 与 `node.body.position` 引用同一数组。位置与角度用下标或 `.set()` 修改。瞬移使用 `teleport` 同步前后位置。
- `stage.step(dt = 1 / 120)` 先记录状态，执行组件系统，再推进旋转和物理，返回接触数组。系统可在该步施力。单步接受 0 到 1 秒，推荐配合 [GameLoop](./runtime.md) 固定步进。`stage.tick` 和 `stage.time` 分别记录已执行步数与模拟秒数。
- `stage.render(renderer, camera = stage.camera, alpha = 1)` 可用 `Renderer4` 绘制投影，或用 `SolidRenderer4` 绘制指定 W 切片的实体表面，返回统计数据。需要叠加自定义图元时，改在 `renderer.begin(camera)` 和 `renderer.end()` 之间调用 `stage.draw(renderer, alpha)`。插值权重 0 表示上一步，1 表示当前步。
- 可单独使用 `new Transform4({ position, rotation, scale, spin })`。按顺序调用 `snapshot()` 保存上一步、`advance(dt)` 推进角度、`sample(alpha)` 更新绘制用的 `matrix` 与 `displayPosition`。先线性插值未折返的角度，再合成正交旋转矩阵。
- `stage.clear()` 清空对象与计时，保留相机、重力和系统。`stage.dispose()` 还会注销系统。渲染器和游戏循环可供多个场景共享，由创建者单独释放。

## 校验与存档边界

`validateStage4(data)` 接受 JSON 字符串或普通对象，返回独立、包含默认值的配置。校验先于几何创建，包括字段白名单、版本、ID 唯一性、向量长度、有限数值范围、相机视锥与正交基。拒绝未知字段、外部脚本、任意网格路径及自定义构造器。外部文件优先使用 JSON 字符串输入。检查普通对象不提供运行不受信 JavaScript 的隔离环境。

每份字符串最多 8,388,608 个 UTF-16 码元。场景最多容纳 256 个物理体，几何总预算为 4096。超立方体、五胞体、十六胞体分别计 1，超盒计 2，二十四胞体计 4，一百二十胞体和六百胞体分别计 48。隐藏对象也占预算。实际流畅度仍取决于碰撞密度、画面覆盖和设备。

`stage.toJSON()` 返回可独立修改的数据，保存相机、重力、模拟时间、步数、对象顺序、材质、前后两步变换、速度和待施加的力。恢复时重新生成几何、数值实体 ID 和接触缓存。自定义系统、输入录像、随机流状态、临时组件和手动修改的世界求解器参数需由游戏另行管理。

## 验证

```sh
node --test tests/scene.test.js
node bench/scene.js
```

基准每帧模拟 64 个动态对象与 8 面边界，执行两次 120 Hz 固定步，再通过实际渲染器做投影、裁剪与图元组装。统计排除 GPU、驱动和显示同步，结束后校验存档往返与投影校验和。
