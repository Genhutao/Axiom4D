# 四维定向超盒

`OBB4` 用世界中心、四个半边长和一个正交矩阵描述四维定向超盒。可以用它做旋转关卡的触发器、角色移动前的碰撞预测、选取和几何检测。所有查询都使用 X、Y、Z、W 四个空间维度。

## 建立定向障碍

```js
import { OBB4, rotation4 } from './engine/index.js'

const gate = new OBB4({
  center: [0, 0, 0, 0],
  halfExtents: [1.2, 1, 0.4, 0.15],
  matrix: rotation4([0, 0, Math.PI / 4, 0, 0, 0])
})
const ship = new OBB4({
  center: [0, 0, 0, 3],
  halfExtents: [0.2, 0.1, 0.2, 0.1]
})
const delta = [0, 0, 0, -6]
const hit = gate.sweepBox(ship, delta)
if (hit) {
  ship.center.set(hit.center)
  console.log(hit.fraction, hit.normal)
}
```

以上障碍在 XW 平面转过 45°。矩阵按列存储，四列分别为超盒的四个局部单位轴。中心默认全零，半边长默认均为 0.5，朝向默认为单位矩阵。

- 移动时修改 `box.center` 的四个分量或使用 `.set(...)`。
- 旋转时调用 `box.setOrientation(matrix)`。每列都必须是单位向量且两两正交。内部会消除单精度输入的微小误差。明显的缩放、剪切和退化基会抛出异常。
- 改变尺寸时调用 `box.setHalfExtents([hx, hy, hz, hw])`，四个半边长都要大于零。避免直接改写内部矩阵与尺寸。

## 查询约定

| 方法 | 返回值 |
| --- | --- |
| `contains(point)` | 点在内部或边界上时为 true |
| `closestPoint(point, out?)` | 超盒内距给定点最近的世界坐标，内部点返回自身的坐标 |
| `support(direction, out?)` | 在指定方向上投影最大的一个角点 |
| `bounds(out?)` | 世界空间中最小轴对齐包围盒的四个半边长，中心与原盒相同 |
| `intersects(other)` | 两个定向超盒是否相交或相切 |
| `intersect(other)` | 超盒接触的 `{normal, depth}`，不相交时为 null |
| `intersectSphere(center, radius)` | 球与超盒的 `{normal, depth}` 或 null |
| `sweepBox(movingBox, delta)` | 移动超盒首次接触时的 `{normal, depth, center, distance, fraction}` 或 null |
| `sweepSphere(origin, radius, delta)` | 球首次接触记录，额外含 `body` 和探测球表面位置 `point` |
| `raycast(origin, direction, maxDistance?)` | 最近射线命中或 null，结构同球扫掠，`point` 与 `center` 重合 |

所有法向都从调用方法的定向超盒指向查询对象。将另一个物体沿 `normal` 移动 `depth` 可以把初始穿透解开到相切。若要得到严格分离，可再多移动一个与场景尺寸相符的小量。当两个中心重合且多个方向的最小深度相同，法向有多个等价选择。

扫掠输入 `delta` 为完整位移，`fraction` 为已完成的位移比例，`distance` 为实际世界距离。所有查询都不改变输入对象。起点重叠时返回零行程与初始穿透深度。射线方向会自动归一化，最大距离默认无限，无限射线的 `fraction` 为 0。

### 同时移动两盒

两个盒都做匀速平动时，可对 B 相对于 A 的位移求首次碰撞比例，再用该比例计算两个中心各自的世界坐标。

```js
import { add4, scale4, sub4 } from './engine/index.js'

function predict(a, b, deltaA, deltaB) {
  const hit = a.sweepBox(b, sub4(deltaB, deltaA))
  if (!hit) return null
  return {
    a: add4(a.center, scale4(deltaA, hit.fraction)),
    b: add4(b.center, scale4(deltaB, hit.fraction)),
    normal: hit.normal
  }
}
```

## 为什么需要 56 组候选轴

两个四维盒的闵可夫斯基差由八条有方向的边生成。一个三维支撑面需要三个线性无关的切向量。枚举八个局部轴中任取三个共有 56 种组合。

| 切向来源 | 组合数 | 对应法向 |
| --- | ---: | --- |
| 三条都来自 A 或都来自 B | 8 | 各超盒自身的四个面轴 |
| 两条来自 A，一条来自 B | 24 | A 的互补二维平面中垂直于 B 切向投影的方向 |
| 一条来自 A，两条来自 B | 24 | B 的互补二维平面中垂直于 A 切向投影的方向 |

实现会跳过秩不足的组合与可直接识别的重复面轴。只测试八个面轴会漏掉混合分离轴。例如回归测试中有一对超盒，八个面轴上的投影都重叠，仅三元组 A0、A1、B2 生成的法向能测出约 0.09127 的间隙。

离散检测逐轴比较两盒投影半径之和与中心间距。若全部重叠，最小非负差值就是解开穿透所需的最短平移量。扫掠模式改为逐轴求满足投影重叠的时间区间，再取所有区间与 [0, 1] 的交集。球扫掠先变换到超盒的局部坐标，再复用 [四维物理](physics.md) 的圆角边界算法。

## 性能和适用范围

实例会缓存最近一对朝向与尺寸的候选轴。只平移中心时可以复用它们，改变朝向或尺寸会重建缓存。先用 `bounds()` 做粗筛可减少大场景中需要逐对检测的数量。只关心是否相交时，`intersects` 可避开生成接触数据。

可以单独查询 `OBB4`，也可通过 [World4 的定向超盒刚体](physics.md#定向超盒刚体) 参与物理步进、传感器和冲量响应。固定朝向和固定尺寸下的直线扫掠可以求出首次接触时间。若扫掠期间有旋转、加速或缩放，需分段更新姿态并检测，每段仍是平动近似。它没有角速度积分、接触流形或角冲量求解。极端扁薄、相距坐标原点很远的物体会受浮点精度影响，推荐保持合理的单位比例。平行和相切测试使用随尺度变化的舍入容差。

执行 `node --test tests/obb.test.js` 做回归测试。独立基准枚举所有角点与广义叉积，核对 300 组随机盒对的穿透深度和首次接触时刻。另有 256 组旋转相切与微小间隙测试。执行 `node bench/obb.js` 分别测固定轴、变化轴、盒扫掠和球扫掠。每项预热 16 批后采样 60 批，报告单次查询的批平均中位数和第 95 百分位，单位为微秒。
