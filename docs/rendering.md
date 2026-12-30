# 投影、切片与渲染

## 选择视图

| 类 | 输入和显示结果 | 遮挡与颜色 |
| --- | --- | --- |
| `Renderer4` | 将整个多胞体从四维投影到三维，再投影到二维。也可绘制已求出的三维截面 | 线、点和透明面按照提交顺序混合，支持渐变和光晕 |
| `SolidRenderer4` | 求出每个凸多胞体与相机空间 W 平面的交集，显示带明暗的三维实体 | 深度缓冲决定可见表面。采用平面法线光照，跳过不透明度为零的物体，其余表面按不透明材质绘制 |

两类渲染器都能交给 `Stage4.render(renderer)`。建议各自持有一个画布。要交替复用同一个 WebGL 画布，应先释放旧渲染器，再创建新渲染器，保留默认深度缓冲设置。浏览器已经分配的 2D 上下文不能改成 WebGL 上下文，反向切换也需要新的画布。

```js
import { Camera4, Renderer4, SolidRenderer4, rotation4, tesseract } from '../engine/index.js'

const camera = new Camera4({ yaw: .55, pitch: -.25, distance4: 5, distance3: 9 })
const wire = new Renderer4(document.querySelector('#wire'))
const solid = new SolidRenderer4(document.querySelector('#solid'))
const mesh = tesseract()
const pose = { matrix: rotation4([.2, .12, .5, .3, .4, .2]), color: 0xa487ff }
wire.begin(camera)
wire.mesh(mesh, { ...pose, pointSize: 6, glow: 8 })
wire.end()
solid.slice = .1
solid.begin(camera).mesh(mesh, pose).end()
```

## 相机

坐标按 X、Y、Z、W 排列。相机先减去 `position`，再乘以可选的四维正交矩阵 `view`。该矩阵将世界向量转入相机坐标。设置 `view` 可以改变切片的法向。偏航角 `yaw` 和俯仰角 `pitch` 只转动观察三维结果的视角。

透视模式先让 `u = distance4 - w`，并将 XYZ 乘以 `distance4 / u`。将 `orthographic` 设为 true 时直接保留 XYZ。随后三维相机仍按透视绘制，视线朝负 Z，世界 Y 朝上。三维焦距由短边的四分之一、`zoom` 和 `distance3` 决定。渲染器在做透视除法之前完成近面裁剪。

- `camera.update(width, height)` 用 CSS 像素更新派生参数。渲染器的 `begin` 会自动调用。
- `camera.project(point)` 返回屏幕 X、Y 和该点的局部像素比例，位于近面以外时返回 null。
- `camera.unproject(x, y, depth, w)` 在指定三维视深坐标和相机空间 W 上反算四维世界点。屏幕只有两个自由度，反投影时要补齐另外两个坐标。
- `camera.orbit(dx, dy)` 用弧度调整朝向。视口中心可用 `offsetX`、`offsetY` 以 CSS 像素移动。

## 帧生命周期

构造时 `backend` 默认 `'auto'`，依次尝试 WebGL 2、WebGL 1 和 Canvas 2D。可传 `'webgl2'`、`'webgl'` 或 `'canvas'` 选择目标后端。用实例的 `backend` 读取实际结果。WebGL 上下文丢失后，驱动会在浏览器恢复上下文时重建着色器和缓冲。暂停的应用需要在 `webglcontextrestored` 时请求一次重绘。

1. 用 CSS 设定画布显示尺寸，布局变化后调用 `resize(cssWidth, cssHeight, pixelRatio)`。默认使用系统像素比，`maxPixelRatio` 默认上限为 2。
2. 每帧调用一次 `begin(camera)`，依次提交物体，最后执行 `end()`。返回的统计含 `calls`、`meshes`、`vertices`、`lines`、`triangles`、`points`，对象会在下一帧复用。
3. 截图时在 `end()` 后同步读取画布。默认 WebGL 未保留上一帧的绘制缓冲。
4. 场景退出时调用 `dispose()`。同一画布只让一个活跃渲染器持有上下文。

## 几何提交

`mesh(geometry, options)` 接受共享的只读几何。位置用 `position` 四元数组，变换用列主序 `matrix`，均匀缩放用 `scale`。操作顺序为缩放、旋转、平移。颜色用 0xRRGGBB。实体渲染要求网格包含三维胞的完整拓扑，直接绘制三维切片可用 `solid.section(section, color)`。实体视图中的 `slice` 是相机空间 W，`far` 是三维视深远裁剪距离，必须大于 `camera.near3`。

透明绘制还支持 `opacity`、`lineOpacity`、`lineWidth`、`faceOpacity`、`pointSize`、`pointColor`、`highlight` 和 `glow`。将线宽、面不透明度或点尺寸设为零即可关闭对应图元。颜色回调 `vertexColor(index, viewW, worldVertices, offset)` 返回 RGB 整数。回调参数中的世界坐标缓冲区由渲染器复用，不要持有跨帧引用。

`line(a, b, color, opacity, width, glow, color2)` 接受四维端点。像素空间辅助线可用 `stroke(x1, y1, x2, y2, ...)`、`dot(x, y, radius, color, opacity, glow)` 和 `triangle(...)`。Canvas 2D 会为完全处于视口内的密集凸多胞体合并相近颜色的路径，保留全部拓扑，弱光晕、透明重叠和颜色渐变会有近似差异。

性能测试见 `bench/render.js` 和 `bench/browser.js`。前者仅测 CPU 数据准备。后者统计浏览器帧回调的间隔，包含合成调度与系统负载。

实体截面使用切片坐标系中的 XYZ，不做额外的 W 透视缩放。要叠加处在同一切片中的线段，或用 `camera.project` 对截面做拾取，请将 `camera.orthographic` 设为 true。独立截面传入的索引必须是有效的三角形顶点索引。
