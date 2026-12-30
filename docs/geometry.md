# 四维变换与凸多胞体

所有坐标均按 `[x, y, z, w]` 排列。W 和另外三个轴一样表示空间距离。时间只参与更新逻辑。矩阵是列主序的 4×4 线性变换，作用在列向量左侧。平移用单独的四维向量表示。默认输出使用 `Float64Array`，需要对接 GPU 时可以传入预分配的 `Float32Array`。

## 最小例子

在项目根目录将下例保存为 `sample.mjs` 并运行 `node sample.mjs`，或者在根目录网页的模块脚本中执行。

```js
import {
  tesseract, rotation4, transformPoints4, slice4, slicePlane4
} from './engine/index.js'

const mesh = tesseract()
const m = rotation4([0, 0, Math.PI / 6, 0, Math.PI / 5, 0])
const world = transformPoints4(mesh.vertices, m, [0, 0, 0, 0.2])
const section = slice4(mesh, 0, world)
console.log(section.vertices.length / 3, section.triangles.length / 3)

const diagonal = slicePlane4(mesh, [1, 1, 1, 1])
console.log(diagonal.faces.length) // 8，中心对角截面为正八面体
```

传给 `Renderer4.mesh` 时，原始网格采用 XYZW 步长 4，切片结果自动采用 XYZ 步长 3。任意法向切片的坐标在局部正交标架中，可直接作为三维模型渲染。

## 六个旋转平面

`PLANES4` 的元素依次为 XY、XZ、XW、YZ、YW、ZW。`rotation4(angles, out?)` 按这个顺序作用于点，角度单位是弧度，省略的角度取零。正角把平面的第一个正轴转向第二个正轴。例如只把第 3 项 XW 设为 π/2，点 `[1,0,0,0]` 会转到 `[0,0,0,1]`。对互补的 XY 与 ZW 平面施加不同转角可实现双旋转。

| 函数 | 约定 |
| --- | --- |
| `vec4(x=0,y=0,z=0,w=0)`、`mat4(out?)` | 创建向量或单位矩阵 |
| `add4(a,b,out?)`、`sub4(a,b,out?)`、`scale4(a,k,out?)` | 向量和、差、标量乘法 |
| `dot4(a,b)`、`length4(a)`、`normalize4(a,out?)` | 内积、欧氏长度、单位化，零向量保留为零 |
| `cross4(a,b,c,out?)` | 三个输入向量的公共法向量，规定 X、Y、Z 的结果为 W |
| `multiply4(a,b,out?)` | 计算 A·B，先应用 B，再应用 A |
| `transpose4(m,out?)` | 转置，正交矩阵的转置等于逆矩阵 |
| `rotatePlane4(m,i,j,angle,out?)` | 左乘单个平面旋转，轴号为 0 到 3 的两个不同整数 |
| `transform4(m,p,out?)` | 变换单个四维点 |
| `transformPoints4(vertices,m,translation=null,out?)` | 批量计算每个点的 M·p+t，可原地写回点缓冲区 |

旋转和矩阵乘法通常不交换。用 `rotation4` 从角度重建矩阵可避免反复累乘小角度造成长期浮点漂移。向量运算、矩阵乘法与转置支持原地写回。输入输出使用同一块内存时，请使用相同的起始位置，避免部分重叠的视图。

## 内置模型与拓扑

| 生成函数 | 尺寸参数 | 顶点 | 棱 | 面 | 胞 |
| --- | --- | ---: | ---: | ---: | ---: |
| `simplex4()` | 外接半径 | 5 | 10 | 10 | 5 |
| `tesseract()` | **半边长** | 16 | 32 | 24 | 8 |
| `crossPolytope4()` | 外接半径 | 8 | 24 | 32 | 16 |
| `cell24()` | 外接半径 | 24 | 96 | 96 | 24 |
| `cell120()` | 外接半径 | 600 | 1,200 | 720 | 120 |
| `cell600()` | 外接半径 | 120 | 720 | 1,200 | 600 |

尺寸默认为 1，要求有限且大于零。统一外接半径为 1 时，请用 `tesseract(0.5)`。另有四种自定义方式。

- `box4([hx,hy,hz,hw])` 用四个半轴尺寸创建超长方体。
- `duoprism4(p,q,radiusXY=1,radiusZW=1)` 构造两个正多边形的笛卡尔积。顶点数为 p×q，胞数为 p+q。
- `extrude4(vertices3,faces3,halfDepth=1)` 将三维凸多面体沿 W 挤出。顶点按 XYZ 平铺，每个面传入一个顶点索引数组。导入时应将共面的三角形合并为一个凸多边形。
- `polytope4(vertices,cells)` 接收平铺的四维坐标和各边界胞的顶点集合。它通过相邻胞的公共顶点推导面和棱。输入须为四维满秩、凸、闭合、无重复顶点的多胞体。构造时检查索引与局部欧拉关系，不能自动修复自交、凹形、缺面或冗余剖分。

网格的 `vertices` 为平铺 XYZW 的 `Float64Array`，`edges` 为每两个索引一条棱的 `Uint32Array`。`faces` 中每个数组按多边形边界顺序保存顶点索引。`cells` 保存胞的顶点索引，`cellFaces` 和 `cellEdges` 分别保存胞对应的面和棱编号。保持拓扑不变，另设缓冲区保存变换后的顶点，可以让多个实体共享原始网格。

## 投影与切片

`project4(point,distance=4,out?,near=1e-4)` 将相机放在 (0,0,0,distance)，投影面取 W=0，缩放系数为 `distance/(distance-w)`。深度小于 near 时返回 `null`，不修改输出缓冲区。`projectSegment4(a,b,distance=4,out?,near=1e-4)` 在透视除法前裁剪线段，返回两组三维坐标或 `null`。完整的两级投影和屏幕拾取可使用 `Camera4`。

`slice4(mesh,w=0,vertices=mesh.vertices)` 返回 W=w 处的独立切片。所有相邻胞共享同一条棱的交点索引。平面恰好穿过顶点、棱、面或整个胞时复用原顶点，剔除重复的共面多边形。三维切片的每个面朝向外部，并用三角扇剖分。`edges` 只包含轮廓棱，内部剖分对角线保存在 `triangles` 的索引关系中。

| `dimension` | 几何意义 | 可用数据 |
| ---: | --- | --- |
| -1 | 相离 | 所有数组为空 |
| 0 | 相切于一点 | 1 个顶点 |
| 1 | 相切于一条棱 | 2 个顶点和 1 条棱 |
| 2 | 相切于一个面 | 1 个多边形及其三角剖分 |
| 3 | 三维凸截面 | 完整外表面、棱与三角形 |

`slicePlane4(mesh,normal,offset=0,vertices=mesh.vertices)` 取归一化法向量 n，截面满足 n·p=offset。offset 是有符号距离。函数返回的 `frame` 与 `planeFrame4(normal)` 相同。标架用单位四元数构造，法向量连续变化时可以平滑跨越 W=0。将一个局部截面顶点还原为四维世界坐标的方法如下。

```js
import { transpose4, transform4 } from './engine/index.js'
const xyz = diagonal.vertices.subarray(0, 3)
const worldPoint = transform4(transpose4(diagonal.frame), [...xyz, diagonal.offset])
```

切片需要保留四维体积的空间变换。优先保留双精度原始坐标和相机附近的局部坐标，避免远离原点时精度损失。重复切片可预分配工作区。下例中 `section` 及其各数组只保证在同一个切片器下次调用前有效，长期保存请使用 `slice4`。

```js
import { createSlicer4, mat4, rotation4, transformPoints4, cell600 } from './engine/index.js'
const shape = cell600()
const slicer = createSlicer4(shape)
const matrix = mat4()
const vertices = new Float64Array(shape.vertices.length)
const angles = new Float64Array(6)

function renderSection(renderer, seconds) {
  angles[2] = seconds * 0.7
  angles[4] = seconds * 0.3
  rotation4(angles, matrix)
  transformPoints4(shape.vertices, matrix, null, vertices)
  const section = slicer.slice(0, vertices)
  renderer.mesh(section, { faceOpacity: 0.16, lineWidth: 1.1 })
}
```

## 凸体点测试和四维射线

`createConvexQuery4(mesh,vertices=mesh.vertices)` 预计算每个胞的外向支撑超平面。构建时检查共面性和凸性。结果是坐标快照，可对同一模型发起多次查询。模型移动后可以重建查询，或在局部坐标内查询逆变换后的射线。

```js
import { box4, createConvexQuery4 } from './engine/index.js'
const gate = createConvexQuery4(box4([1, 2, 3, 4]))
console.log(gate.contains([0, 0, 0, 3])) // true
const hit = gate.raycast([0, 0, 0, 9], [0, 0, 0, -2], 5)
console.log(hit.distance, hit.point[3]) // 5, 4
```

`contains` 包含边界。`raycast(origin,direction,maxDistance=Infinity)` 会单位化非零方向，返回沿射线遇到的第一个边界点。起点严格在内部时取出射点并设置 `inside=true`。起点位于边界时距离为零。结果还有 `point`、`normal`、`cell` 和 `distance`。射线未命中或边界超出距离限制时返回 `null`。这是静态几何查询，物理世界的碰撞响应见 [物理模块](physics.md)。

## 核验

运行 `node --test tests/math.test.js tests/geometry.test.js` 检查六平面转向、双旋转、矩阵别名、近面裁剪、多胞体组合关系、退化截面、闭合性、法向绕序和四维射线。运行 `node bench/geometry.js` 可测试批量变换及沿 W 扫描四种网格。基准预热 12 组，统计 60 组批次中每次操作均耗时的中位数和第 95 百分位。切片基准复用顶点和工作区，计时包括拓扑校验，不包含首次生成、GPU 上传、屏幕绘制和界面刷新。
