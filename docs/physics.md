# 四维碰撞与动力学

`World4` 在独立的 X、Y、Z、W 四个轴上计算位置、速度、距离和碰撞。相机旋转、投影和切片不改变物理世界。两个物体即使在画面上重叠，沿 W 分得足够开时也能互相穿过。

## 最小示例

以下示例可在项目根目录使用 ES 模块运行。球在 W 轴上运动，撞上静止超盒后反弹。

```js
import { World4 } from './engine/physics.js'

const world = new World4({ fixedDt: 1 / 120 })
const ball = world.add({
  radius: 0.25, position: [0, 0, 0, 0], velocity: [0, 0, 0, 6],
  restitution: 1, friction: 0
})
const wall = world.add({
  shape: 'box', halfExtents: [4, 4, 4, 0.05],
  position: [0, 0, 0, 2], mass: 0
})

for (let frame = 0; frame < 60; frame++) {
  const alpha = world.advance(1 / 60)
  for (const c of world.contacts) {
    if (c.a === ball && c.b === wall) console.log(c.time, c.normal)
  }
  const drawPosition = ball.interpolate(alpha)
}
```

## 步进与时间

- 如果上层游戏循环已经固定步长，每个逻辑帧调用一次 `world.step(dt)`。它直接模拟给定秒数并返回接触数组，省略参数时使用 `fixedDt`。调用 `step(0)` 仍会检测并修正穿透。
- 当输入是渲染帧的真实时间差，调用 `world.advance(realDt)`。它累计余数，按 `fixedDt` 步进，并返回插值系数 `alpha`。每帧至多追赶 `maxSubsteps` 个逻辑帧，丢弃的整步秒数记入 `stats.droppedTime`。同一时间差只交给一套步进逻辑。
- `body.interpolate(alpha, out)` 在 `previousPosition` 与 `position` 之间插值。可传入预分配数组减少渲染分配，插值会带来一个逻辑帧的视觉延迟。瞬移请用 `body.teleport(position)`，它同步两份坐标并保留速度。
- `world.time` 是已经模拟的秒数。时间与位置的单位可由游戏约定，推荐用秒和米，并让单步距离与碰撞体尺寸同量级。

| World4 构造参数 | 默认值 | 含义 |
| --- | --- | --- |
| gravity | [0, 0, 0, 0] | 四维重力加速度，可写入任意方向 |
| fixedDt | 1 / 120 | 固定步长，单位为秒 |
| maxSubsteps | 12 | 一次 advance 的步数上限 |
| iterations | 5 | 每个逻辑步末的接触求解轮数上限 |
| maxEvents | 24 | 单个动态刚体在一个逻辑步内的连续响应批次上限 |
| maxPendingEvents | 65536 | 同时保留的待处理命中预测数上限，含传感器 |
| bounceThreshold | 0.2 | 法向相对速率低于此值时停止回弹 |
| slop | 1e-7 | 允许的微小穿透深度 |

## 刚体与碰撞过滤

`world.add(options)` 创建并返回 `Body4`。也可以单独构造 `new Body4(options)` 再交给 `add`。同一个刚体一次只能归属一个世界。用 `world.remove(body)` 移除，`world.clear()` 清空全部物体、接触记录及计时器。遍历可读 `world.bodies`，增删请使用上述方法。

| Body4 构造参数 | 默认值 | 含义 |
| --- | --- | --- |
| shape | 'sphere' | 'sphere' 表示四维球，'box' 表示轴对齐超盒，'obb' 表示定向超盒 |
| radius | 0.5 | 球半径，必须大于零 |
| halfExtents | [0.5, 0.5, 0.5, 0.5] | 超盒沿四个局部轴的半边长，必须都大于零 |
| matrix | 单位矩阵 | 仅 'obb' 使用的朝向，以正交矩阵的四列表示 |
| position、velocity | 各 [0, 0, 0, 0] | 初始位置与线速度 |
| mass | 1 | 大于零为动态刚体，零为静态 |
| kinematic | false | 开启后按指定速度移动，忽略外力、重力和碰撞冲量 |
| restitution | 0.25 | 恢复系数，范围为 0 到 1，碰撞双方取较大值 |
| friction | 0.35 | 非负库仑摩擦系数，双方取几何平均 |
| damping | 0 | 非负速度衰减率，每秒乘以 exp(-damping) |
| gravityScale | 1 | 重力倍数 |
| sensor | false | 只记录接触，无碰撞响应 |
| enabled | true | 关闭时不步进，也不参与查询或碰撞 |
| group、mask | 1、-1 | 32 位分组位与接收掩码 |
| ccd | 'auto' | 自动、true 强制、false 不主动请求连续检测 |
| userData | null | 业务数据，可存放场景对象或标识 |

数组参数按值读入。可以直接改写 `position`、`velocity`、`force` 的四个分量，或用它们的 `.set([x, y, z, w])`。改变球大小时写 `body.radius`，它会同步包围盒。改变超盒大小时写 `body.halfExtents` 的分量。请保持所有分量有限、半边长为正，创建后不要更换形状种类。

`applyImpulse([jx,jy,jz,jw])` 立即将速度增加冲量除以质量。`applyForce([fx,fy,fz,fw])` 累加力，对当前 `step` 或 `advance` 的所有子步生效，完成至少一步有效时间推进后清零。持续推力需要每次重新施加，固定逻辑循环可简化输入采样。

两个物体同时满足 `(a.group & b.mask) !== 0` 和 `(b.group & a.mask) !== 0` 才可能发生接触。两者都没有动态质量时只检查含传感器的组合。

### 定向超盒刚体

```js
import { rotation4, World4 } from './engine/index.js'

const physics = new World4()
const ship = physics.add({
  shape: 'obb', halfExtents: [0.25, 0.1, 0.3, 0.15],
  matrix: rotation4([0, 0, 0.3]), velocity: [0, 0, -4, 0]
})
physics.add({
  shape: 'obb', halfExtents: [2, 2, 0.1, 1],
  matrix: rotation4([0, 0.4, 0, 0, 0, 0.25]), mass: 0, position: [0, 0, -3, 0]
})
const hit = physics.sweepOBB(ship.obb, [0, 0, -5, 0], { ignore: ship })
const touching = physics.overlapOBB(ship.obb, { ignore: ship })
physics.step()
```

定向超盒与球、轴对齐超盒以及其他定向超盒之间都支持过滤、传感器、离散检测、连续检测和线性冲量响应。通过 `body.obb` 可直接使用 [OBB4 的点查询和支撑映射](obb.md)。刚体与定向超盒共用中心、半边长和矩阵数组。旋转请在两步之间用 `body.setOrientation(rotation4(angles))` 更新，它同时校验正交性。请勿将朝向直接写入矩阵内部。碰撞时不产生角速度，同一步中也不会扫描旋转经过的体积。

### 读取接触

`world.contacts` 收集最近一次 `step` 或 `advance` 内的所有接触。同一对物体即使在多个子步反复相撞也只记录一次。每条记录有以下字段。

- `a` 和 `b` 按加入世界的编号排序。`normal` 从 a 指向 b。
- `time` 是首次接触的模拟秒数。连续检测使用命中时刻，离散检测使用当前逻辑步的结束时刻。
- `depth` 是本次检测到的最大穿透深度。`sensor` 表示至少有一方为传感器。`continuous` 指示首次命中是否来自连续检测。

接触数组、记录及法向缓冲区在下一次步进时会被复用。如果需要回放，保存编号并复制法向，例如 `{ a: c.a.id, b: c.b.id, normal: c.normal.slice(), time: c.time }`。

## 空间查询

```js
const options = { ignore: ball, includeSensors: false, mask: -1 }
const ray = world.raycast([0, 0, 0, 0], [0, 0, 0, 2], 8, options)
const hit = world.sweepSphere(ball.position, ball.radius, [0, 0, 0, 5], options)
const near = world.overlapSphere(ball.position, 3, options)
const inside = world.overlapBox([0, 0, 0, 0], [1, 2, 3, 4], options)
```

查询使用当前坐标快照，目标在查询期间视为静止。所有查询默认跳过传感器和已禁用物体。选项 `ignore` 排除单个刚体，`mask` 匹配目标的 `group`，还可传 `filter: body => boolean`。重叠查询返回相交的刚体数组，包含相切情形。

`raycast(origin, direction, maxDistance, options)` 自动归一化方向，最大距离默认无限。`sweepSphere(origin, radius, delta, options)` 的最后一个向量表示**位移**，可传零位移检查起始重叠。两者都返回最近命中或 `null`。同距命中取先加入世界的物体。三种形状都能作为查询目标。`overlapOBB(box, options)` 和 `sweepOBB(box, delta, options)` 接受独立的 `OBB4` 或 `body.obb`，使用刚体自身作探针时要指定 `ignore` 排除自身。

| 命中字段 | 含义 |
| --- | --- |
| body | 被命中的刚体 |
| center、point | 命中时的球心和探测球表面位置，射线时两者相同。定向盒扫掠只提供盒中心 center，因接触可能覆盖整个面 |
| normal | 从目标外表面指向探测体的单位法向 |
| distance、fraction | 已行进距离和总程比例，无限长射线的比例为 0 |
| depth | 从内部出发时的初始穿透量，否则为 0 |

## 算法、性能和限制

宽阶段按动态分布选择扫描轴，复用上一帧排序，并沿其余三轴剔除无关对。定向超盒会按当前朝向计算世界空间包围范围。球与轴对齐超盒的配对使用四维圆角超盒算法，球与定向超盒则先变换到盒的局部坐标。球扫过超盒时按各坐标穿越面的时刻分段，在每段求解平方距离的二次方程，避免把超盒圆角外侧误算为命中。两个超盒只要有一个带朝向就使用最多 56 个候选轴做分离轴测试。求解器沿接触法向施加冲量，在正交的三维切空间计算摩擦，并用多次局部修正消除穿透。

### 大批高速物体的连续检测

默认连续检测在单步位移超过最小半尺寸一半时启动。只要任一方请求就会检测相对运动。高速子弹、很薄的触发面和需要检测擦边的物体建议显式使用 `ccd: true`。

初始扫描把可能的命中放入按时间排序的队列。同刻命中按刚体 ID 稳定排序，再逐对施加冲量。反弹后，旧轨迹上尚未发生的命中会失效，包括被墙挡住的传感器。只有运动轨迹改变的刚体需要重新查询。在至少有 48 个启用物体的场景中，局部查询使用可更新的四维包围盒树。没有物体请求连续检测时不会创建事件队列或构造树。

例如 512 枚子弹分别撞上同一堵静态墙，即使每枚子弹的命中时刻不同，每个刚体也只消耗一次响应预算。同时撞上两堵垂直墙面的同一物体也只消耗一批。墙面若是可移动的动态刚体，连续受到不同时刻的撞击则会逐批消耗它自己的预算。

若某个动态刚体即将超出 `maxEvents`，或队列清理失效条目后仍超过 `maxPendingEvents`，整个世界在本步的平移会停在已检查到的时刻，再做离散接触修正。这样可以避免沿未检查的剩余轨迹直接穿墙。该步时钟仍正常推进，已施加的重力、阻尼和力不会回滚，其他刚体的运动也可能短暂放缓。若初次构建队列就超限，本步可能完全没有位移。

`world.stats` 在每次公开的 `step` 或 `advance` 开始时重置。一次 `advance` 可能包含多个逻辑步。可据以下指标识别限额及调节策略。

| 字段 | 含义 |
| --- | --- |
| steps、candidates、contacts | 执行的逻辑步数、窄阶段候选对总数、去重后的接触数 |
| ccdPasses | 连续检测初次扫描和局部重检次数之和 |
| ccdBatches、ccdImpacts | 发生响应的时间批次数、实际求解的连续撞击次数 |
| ccdQueuePeak | 待处理预测队列的最大长度 |
| ccdDiscarded | 轨迹变化后丢弃的旧命中预测数 |
| ccdOverflows、ccdQueueOverflows | 截停的逻辑步数、其中因队列上限触发的次数 |
| ccdClippedTime | 因连续检测限额而未执行平移的总秒数 |
| droppedTime | 实时追赶超过 maxSubsteps 时丢弃的整步秒数，单独统计 |

```js
world.advance(realDt)
if (world.stats.ccdOverflows) {
  const { ccdClippedTime, ccdQueueOverflows, ccdQueuePeak } = world.stats
  console.warn('本帧运动被截停', { ccdClippedTime, ccdQueueOverflows, ccdQueuePeak })
}
```

连续反弹过多时可减小固定步长或提高 `maxEvents`。若 `ccdQueueOverflows` 大于零，先检查碰撞过滤掩码，避免给彼此无关的子弹设置互撞，再按内存预算提高 `maxPendingEvents`。队列限额只约束预测事件，不约束已有宽阶段候选对和接触数组。

该求解器支持平动。它未实现六个旋转平面的角动量、复杂网格、关节或休眠。密集重叠时扫描仍可能退化为两两计算，空间查询线性遍历当前物体。大规模静态场景宜按区域启用刚体。强约束堆叠建议提高迭代数并实测。

运行 `node --test tests/physics.test.js` 检查物理回归，其中包含与穷举结果及数值求根结果的对比、同刻正交约束、反弹后连锁撞击、传感器遮挡及两类预算耗尽。运行 `node bench/physics.js` 可测稀疏场景、密集场景、高速传感器、512 枚子弹同刻与错峰撞墙、球扫掠。每项预热 40 次，随后报告 120 个样本的中位数与第 95 百分位。结果是物理耗时，不包含渲染。
