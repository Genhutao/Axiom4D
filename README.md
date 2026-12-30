# Axiom 4D

[下载离线版](https://github.com/Genhutao/Axiom4D/releases/latest/download/Axiom4D-Offline.zip) · [下载开发包](https://github.com/Genhutao/Axiom4D/releases/latest/download/Axiom4D-SDK.zip) · [性能与兼容性报告](./docs/validation.md) · [MIT 许可证](./LICENSE)

Axiom 4D 是一个用 JavaScript 编写的四维游戏引擎，带交互式实验室、场景编辑器和一款飞行游戏。坐标为 **X、Y、Z、W 四个空间轴**，时间以独立的固定步长推进。几何、物理、输入和场景可脱离浏览器运行。发行文件不依赖外部资源或在线服务。

![Axiom 4D 空间实验室中的超立方体投影与六平面旋转控制](./docs/images/workbench.png)

**快速体验**　解压离线版，双击 `Axiom4D.html`。在「空间实验室」按住 Shift 拖动，或在「游戏演示」里按 Q、E 切换 W 层。

| 场景编辑 | 相位穿梭 |
| --- | --- |
| ![编辑器中的四维物体与碰撞属性](./docs/images/studio.png) | ![相位穿梭的第一道门和晶体](./docs/images/game.png) |

## 直接运行

| 文件 | 用途 |
| --- | --- |
| [Axiom4D.html](./Axiom4D.html) | 用浏览器直接打开，进入实验室、编辑器或游戏 |
| [examples/sandbox.html](./examples/sandbox.html) | 四维物理沙盒，可以改变重力方向、添加物体、施加冲量和导出场景 |
| [examples/starter.html](./examples/starter.html) | 小型起点示例，观察物体沿 W 轴在两堵墙之间反弹 |
| [examples/starter.js](./examples/starter.js) | 对应示例的可编辑源码 |
| [examples/cluster.stage.json](./examples/cluster.stage.json) | 在场景编辑器中载入，查看四维容器内的 16 个运动物体和 8 个边界 |
| [examples/perfect-flight.replay.json](./examples/perfect-flight.replay.json) | 在游戏页点「载入录像」，观看完整通关或中途接管 |
| [dist/axiom4d.js](./dist/axiom4d.js) | 可直接导入的 ES 模块开发包 |
| [dist/axiom4d.global.js](./dist/axiom4d.global.js) | 普通 script 标签加载，导出全局对象 `Axiom4D` |
| [dist/axiom4d.d.ts](./dist/axiom4d.d.ts) | TypeScript 类型声明 |

无需安装依赖即可双击三个预打包 HTML 文件。根目录 `index.html` 是模块源码的开发入口，需要本地 HTTP 服务。直接打开模块源码可能受到浏览器的本地文件限制。

## 第一次使用

**观察四维旋转**。在「空间实验室」中选择超立方体，点击「归零」，拖动 XW 滑杆到 90°。沿 X 分开的顶点会逐渐在 W 上分开。切换到「切片」，调整 W 坐标，观察同一个物体在不同位置的三维截面。关闭「实体光照」可观察截面内部的棱和顶点。

**制作场景**。打开「场景编辑」，用下拉框选取物体，也可以直接拖动物体中心。设置位置、旋转角度、角速度、碰撞体与重力。点击播放后，编辑器在场景副本中推进模拟。暂停可查看当前物理状态，停止会返回原始编辑状态。下载图标导出当前状态的 Stage4 JSON。可将沙盒导出的场景直接导入编辑器。

**试玩相位穿梭**。飞船沿负 Z 自动前进，方向键或 WASD 控制 XY，Q 和 E 切换 W 层。对准门平面上的准星，穿过青色开口，躲避红墙。紫色虚框表示推荐通道在另一 W 层。全程 54 个模拟秒，共 20 道门和 40 枚晶体。移动端提供摇杆和切层按钮。音效默认关闭，点击扬声器才会启用。

| 操作 | 实验室 | 场景编辑 | 游戏 |
| --- | --- | --- | --- |
| 空格 | 播放或暂停 | 试运行或暂停 | 开始、暂停、继续 |
| 拖动 | 旋转三维视角 | 移动物体中心或旋转视角 | 触屏摇杆 |
| Shift + 拖动 | 旋转 XW、YW | 旋转视角 | — |
| 滚轮或双指 | 缩放 | 缩放 | — |
| R | 复位视角 | 复位视角 | 重新开始 |
| Ctrl / Cmd + Z | — | 撤销，配合 Shift 重做 | — |
| Escape | 关闭操作指南 | 停止预览 | 暂停 |
| F | 全屏 | 全屏 | 全屏 |

在桌面版游戏中暂停，可导出本次飞行的输入录像。播放时可接管并从当前逻辑步继续。录像只存储六个游戏动作，不含摄像头、视频或系统键盘文本。重新开始会替换内存中的本局记录。三个页面各有专用数据格式，实验室配置为 `.scene.json`，可编程场景为 `.stage.json`，游戏输入录像为 `.replay.json`。关闭页面前请导出需要保留的内容。

## 嵌入游戏

在 HTML 中放置画布，再导入引擎。下面的代码可从项目根目录由 HTTP 服务器提供。

```html
<canvas id="screen" style="width:100%;height:75vh;background:#090b15"></canvas>
<script type="module">
  import { GameLoop, Renderer4, Stage4 } from './dist/axiom4d.js'
  const canvas = document.querySelector('#screen')
  const renderer = new Renderer4(canvas)
  const stage = new Stage4({
    camera: { yaw: .4, pitch: -.2, zoom: .75 },
    objects: [{
      id: 'player', mesh: 'tesseract', color: 0x85cdff, glow: 8,
      position: [0, 0, 0, 0], spin: [0, .3, .5, 0, .2, 0],
      body: { shape: 'obb', mass: 1 }
    }]
  })
  new ResizeObserver(() => renderer.resize(canvas.clientWidth, canvas.clientHeight)).observe(canvas)
  const loop = new GameLoop({
    hz: 120,
    update(dt) { stage.step(dt) },
    render(alpha) { stage.render(renderer, stage.camera, alpha) }
  })
  loop.start()
</script>
```

将 `Renderer4` 换成 `SolidRenderer4` 并设置 `renderer.slice` 即可进行实体切片。修改 `stage.camera.view` 可旋转整个四维观察坐标系。开发时可以用 `Stage4.fromJSON(text)` 加载编辑器导出的场景。

## 开发与测试

已使用 Node.js 22 验证开发脚本。Windows PowerShell 若禁用 npm.ps1，请用 npm.cmd 调用相同命令。运行时没有第三方依赖，开发依赖版本锁定在 package-lock.json 中。

```sh
npm ci
npm start
npm run build
npm test
npm run test:types
npm run bench
npm run verify
```

`npm start` 默认监听本机 `127.0.0.1:4173`，可用 `npm start -- 8080` 更换端口。`npm run build` 重新生成独立页面、两个 SDK 包、类型文件和示例页面。若要运行浏览器检查，先安装对应的 Playwright 浏览器。

```sh
npx playwright install chromium firefox webkit
npm run test:all-browsers
npm run test:pipeline
node scripts/validate-replay.js chromium,firefox,webkit
node scripts/browser-test.js --engines=chromium,firefox,webkit,edge
node bench/browser.js chromium,firefox,webkit
npm run test:soak -- 60
npm run test:endurance -- 60
```

Edge 测试要求本机已安装 Microsoft Edge。浏览器检测和持续运行日志写入 `artifacts/`。第一项耐久测试循环运行关卡逻辑、旋转和几何切片，第二项耐久测试覆盖高速碰撞、混合物理体、场景存档往返、两种渲染路径和软件深度缓冲。参数为运行秒数或带时区的 ISO 结束时刻。

运行 `npm run samples` 重建示例场景和通关录像。`npm run verify` 对照源码与两种发行包的公开导出、场景模拟、示例和文档链接。Windows 可使用 PowerShell 运行 `./scripts/release.ps1` 重新打包，并逐文件校验压缩包内容。

工作台会在持续慢帧时自动降低渲染分辨率，保留完整几何和固定模拟步长。暂停或截图时恢复原分辨率。可在网址末尾添加 `?quality=fixed` 固定画质，或用 `?backend=canvas` 检查不使用 WebGL 的回退路径。

若要复现多轮检查，在安装所需浏览器并构建后运行 `node scripts/acceptance.js chromium,firefox,webkit`。脚本依次运行集成、画布复用、上下文恢复、完整录像和三轮分辨率对照测试。生成本机报告前还需运行 `node --test --test-reporter=spec tests/*.test.js > artifacts/unit-tests.txt` 和 `npm run bench > artifacts/node-benchmarks.txt`，然后运行 `npm run report`。

## 引擎模块

| 领域 | 说明 |
| --- | --- |
| [四维数学与几何](./docs/geometry.md) | 六平面旋转、六种正多胞体、双棱柱、挤出、任意法向切片、凸体射线 |
| [投影与实体渲染](./docs/rendering.md) | 双重透视、近面裁剪、WebGL 2 / 1 批处理、Canvas 2D 和软件深度缓冲 |
| [场景](./docs/scene.md) | Stage4、组件、物理绑定、插值、验证和序列化 |
| [物理](./docs/physics.md) | 四维球、轴对齐超盒、定向超盒、连续碰撞、空间查询和传感器 |
| [定向超盒](./docs/obb.md) | 四维分离轴、最小穿透、球扫掠与盒扫掠 |
| [运行时与输入](./docs/runtime.md) | 固定步长、组件查询、键盘、指针、手柄、可复现随机数 |
| [输入回放](./docs/replay.md) | 逻辑步录制、压缩、校验、播放与定位 |
| [空间音效](./docs/audio.md) | 立体声方向、四维距离衰减、音效缓冲与资源释放 |
| [验证记录](./docs/validation.md) | 实际测试环境、浏览器矩阵、帧率及已知边界 |

## 适用范围

实体切片针对凸多胞体。复杂场景可以组合多个凸体。透明投影使用提交顺序混合，实体截面采用深度测试和平面光照。物理解算平移和接触冲量，定向盒每个逻辑步更新朝向，尚无角动量求解和连续旋转碰撞。超过连续碰撞预算时，物理世界会停止本步剩余移动并记录诊断计数。可通过减小时间步、调整预算或简化碰撞体控制开销。

此版本面向现代浏览器和 Node.js。物理沙盒、编辑器与飞行示例不依赖网络。不同图形驱动、像素比与刷新率会改变性能。移动尺寸验证使用模拟视口，未在实体手机上运行。

## 开源许可

项目采用 [MIT 许可证](./LICENSE)。发布的 SDK 和独立 HTML 文件均保留许可证全文。
