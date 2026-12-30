# 验证记录

报告生成于 2026-12-30 14:23:44（北京时间）。统计来自本机运行。浏览器使用 Playwright 无头模式，移动布局通过调整视口验证。测试未覆盖实体手机和所有操作系统。

## 自动化检查

- Node.js v22.22.2 测试通过 162 项，失败 0 项。测试覆盖数学、拓扑、裁剪、软件深度缓冲、物理、录制回放、场景和编辑流程。
- 浏览器功能检查通过 9 组，覆盖入口加载、六个形体、切片、控制面板、文件往返、场景试运行、键盘切层和移动布局。完整模式还检查了下载的 PNG 是否含有发光图元。

| 测试 | 浏览器版本 | 实际后端 |
| --- | --- | --- |
| chromium-webgl2-http | 161.0.8219.4 | WebGL 2 |
| chromium-webgl-file | 161.0.8219.4 | WebGL 1 |
| chromium-canvas-file | 161.0.8219.4 | Canvas 2D |
| edge-auto-http | 159.0.4402.78 | WebGL 2 |
| edge-canvas-file | 159.0.4402.78 | Canvas 2D |
| firefox-auto-http | 162.0.1 | WebGL 2 |
| firefox-canvas-file | 162.0.1 | Canvas 2D |
| webkit-auto-http | 27.2 | WebGL 2 |
| webkit-canvas-file | 27.2 | Canvas 2D |

同一画布上先后切换投影、实体、投影管线，通过 8 组像素检查。4 组 WebGL 2 环境实际触发上下文丢失并核对了恢复后的首帧。

### 从离线文件回放完整游戏

录像固定为 6,480 个逻辑步，模拟时长 54 秒。下表记录从载入录像到通关的实际用时，受浏览器调度和低帧率补步上限影响。每次回放后都加载了 24 个物体的示例场景进行实体预览。

| 浏览器 | 用时 | 结果 | 得分 | 晶体 | 耐久 |
| --- | ---: | --- | ---: | ---: | ---: |
| chromium | 54.58 s | 抵达终点 | 8760 | 40 / 40 | 5 |
| edge | 56.59 s | 抵达终点 | 8760 | 40 / 40 | 5 |
| firefox | 54.45 s | 抵达终点 | 8760 | 40 / 40 | 5 |
| webkit | 67.41 s | 抵达终点 | 8760 | 40 / 40 | 5 |

## 帧率与流畅度

平台为 win32 10.0.26200，处理器为 12th Gen Intel(R) Core(TM) i5-12400F。浏览器视口为 1366 × 768，画布为 1052 × 710，像素比为 1。每场景先预热 25 帧，然后采集 120 个连续 requestAnimationFrame 间隔。每格依次为平均 FPS 和第 95 百分位帧间隔（毫秒），后者越低越好。

| 浏览器 | 图形后端 | 超立方体 | 120 胞体 | 实体截面 | 飞行游戏 |
| --- | --- | ---: | ---: | ---: | ---: |
| chromium | WebGL 2 | 60.00 / 16.70 | 60.00 / 16.70 | 60.00 / 16.70 | 59.51 / 16.70 |
| chromium | Canvas 2D | 44.17 / 33.40 | 46.45 / 33.40 | 60.01 / 16.80 | 40.45 / 33.40 |
| edge | WebGL 2 | 59.44 / 16.80 | 59.45 / 16.80 | 59.94 / 16.80 | 58.96 / 16.80 |
| edge | Canvas 2D | 59.44 / 16.80 | 59.94 / 16.80 | 59.95 / 16.80 | 59.45 / 16.80 |
| firefox | WebGL 2 | 46.91 / 42.78 | 37.89 / 51.24 | 43.45 / 49.34 | 57.09 / 27.20 |
| firefox | Canvas 2D | 19.55 / 83.42 | 20.38 / 95.96 | 45.93 / 45.02 | 15.75 / 121.62 |
| webkit | WebGL 2 | 16.46 / 129.00 | 6.72 / 380.00 | 10.38 / 181.00 | 5.12 / 518.00 |
| webkit | Canvas 2D | 8.12 / 305.00 | 5.75 / 366.00 | 4.86 / 519.00 | 4.17 / 477.00 |

固定分辨率的测量保留了慢帧。后台负载、显卡驱动、浏览器图形策略都会改变帧率。Windows 上的 WebKit 测试构建不代表 macOS 或 iOS 的 Safari。在工作台默认模式下，持续慢帧会触发动态分辨率，暂停和导出图片时恢复原分辨率。

各环境返回的图形标识如下，部分浏览器会隐藏或泛化硬件名称。

- chromium 161.0.8219.4 · ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
- edge 159.0.4402.78 · ANGLE (AMD, Radeon RX 5500 XT (0x00007340) Direct3D11 vs_5_0 ps_5_0, D3D11)
- firefox 162.0.1 · ANGLE (AMD, Radeon R9 200 Series Direct3D11 vs_5_0 ps_5_0), or similar
- webkit 27.2 · Apple GPU

### 发行包复测

将浏览器任务串行执行，避免不同浏览器同时占用图形设备。通过 10 / 10 项。

每种模式重复三轮，每轮每场景采集 180 个帧间隔。表中是三轮平均 FPS 的中位数，每格顺序为固定分辨率 / 自适应分辨率。后一种模式只在持续慢帧时减小绘制缓冲。实际画布尺寸保存在原始记录中。

| 浏览器 | 后端 | 超立方体 | 120 胞体 | 实体截面 | 飞行游戏 |
| --- | --- | ---: | ---: | ---: | ---: |
| chromium | WebGL 2 | 59.34 / 60.00 | 59.02 / 60.00 | 59.34 / 59.67 | 59.02 / 59.67 |
| chromium | Canvas 2D | 40.60 / 43.03 | 43.38 / 48.22 | 59.35 / 60.00 | 35.41 / 40.76 |
| edge | WebGL 2 | 58.01 / 59.94 | 58.64 / 56.19 | 58.32 / 58.32 | 58.01 / 57.39 |
| edge | Canvas 2D | 59.61 / 58.32 | 58.96 / 59.61 | 58.96 / 57.39 | 58.96 / 59.61 |
| firefox | WebGL 2 | 20.26 / 39.81 | 15.03 / 37.17 | 20.52 / 50.30 | 13.96 / 41.18 |
| firefox | Canvas 2D | 9.28 / 11.65 | 10.67 / 19.73 | 22.86 / 35.54 | 9.03 / 34.07 |
| webkit | WebGL 2 | 10.17 / 5.91 | 4.00 / 7.32 | 8.83 / 4.09 | 7.83 / 11.07 |
| webkit | Canvas 2D | 6.90 / 5.16 | 9.70 / 5.21 | 10.39 / 5.24 | 7.91 / 8.07 |

## CPU 基准

下列结果只衡量相关功能和数据准备，不含屏幕显示。p50 为样本中位数，p95 为第 95 百分位。

```text
> axiom4d@0.1.0 bench
> node bench/geometry.js && node bench/physics.js && node bench/obb.js && node bench/runtime.js && node bench/scene.js && node bench/render.js

4D transform + translation, 32768 points (float64), batches of 12  p50=0.29906 ms/op  p95=1.15177 ms/op  109.6 M vertices/s
W sweep, tesseract (8 cells), batches of 300  p50=0.00293 ms/op  p95=0.01394 ms/op  341297 sections/s
W sweep, cell24 (24 cells), batches of 160  p50=0.00947 ms/op  p95=0.08028 ms/op  105611 sections/s
W sweep, cell120 (120 cells), batches of 20  p50=0.05521 ms/op  p95=0.31501 ms/op  18114 sections/s
W sweep, cell600 (600 cells), batches of 20  p50=0.08186 ms/op  p95=0.27849 ms/op  12216 sections/s
World4 1024 bodies + 8 walls, span 24, 120 Hz (120 samples)  p50=0.838 ms  p95=3.405 ms  pairs=14.4  contacts=11.0
World4 512 bodies + 8 walls, span 6, 120 Hz (120 samples)  p50=1.332 ms  p95=7.855 ms  pairs=326.3  contacts=44.3
World4 1200 units/s between thin walls, 32 sensors (120 samples)  p50=0.105 ms  p95=0.334 ms  pairs=43.8  contacts=29.0
World4 512 bullets at 1200 units/s, simultaneous (120 samples)  p50=1.122 ms  p95=11.929 ms  pairs=1024.0  contacts=512.0
World4 512 bullets at 1200 units/s, staggered (120 samples)  p50=1.654 ms  p95=9.967 ms  pairs=1024.0  contacts=512.0
World4 8 sphere sweeps over 1032 bodies (120 samples)  p50=0.225 ms  p95=0.920 ms
OBB4 overlap and minimum translation, fixed axes (1024 queries/batch)  p50=0.486 us/query  p95=1.849 us/query
OBB4 overlap and minimum translation, changing axes (256 queries/batch)  p50=2.668 us/query  p95=15.562 us/query
OBB4 linear box sweep (1024 queries/batch)  p50=1.416 us/query  p95=3.888 us/query
OBB4 rounded sphere sweep (512 queries/batch)  p50=0.781 us/query  p95=6.191 us/query
Scene 16384 entities, four archetypes, 4D integration + input, 20-tick batches  p50=0.1708 ms/tick  p95=0.3936 ms/tick  95.9 M updates/s
Stage4 64 dynamic + 8 walls, 2 x 120 Hz steps + CPU projection, 120 frames  p50=0.613 ms/frame  p95=3.085 ms/frame  saved=71860 chars
8 cells, CPU projection + GPU buffer packing: median 0.0231 ms/frame, p95 0.1387 ms/frame (50-frame batches)
600 cells, CPU projection + GPU buffer packing: median 0.4390 ms/frame, p95 2.8167 ms/frame (50-frame batches)
120 cells, CPU projection + GPU buffer packing: median 0.8567 ms/frame, p95 1.8332 ms/frame (50-frame batches)
```

## 持续运行

两组测试在开发过程中分别启动。进程使用启动时载入的模块，后续源码调整不会替换运行中的模块。首次采样、末次采样和采样峰值使用显式垃圾回收后的 JavaScript 堆数据。短期波动不能单独用于判断泄漏。

### 关卡和切片

- 2026-12-30 04:07:10 至 2026-12-30 07:50:00，共 222.8 分钟。测试通过。
- 完成 1,604,354 个逻辑步、401,088 次网格与截面校验、208 局完整通关和 104 局预期失败重开。
- 初始、末次和采样峰值分别为 5.82、6.56、6.58 MiB。

### 高速碰撞与场景往返

- 2026-12-30 04:58:35 至 2026-12-30 07:50:00，共 171.4 分钟。测试通过。
- 完成 16,195,584 次预期高速命中、759,168 次场景步进和 1,055 次存档恢复。每批校验响应方向、无预算溢出、坐标范围与软件光栅输出。
- 初始、末次和采样峰值分别为 7.30、7.42、8.06 MiB。

## 边界与复测

- 功能检查和帧率基准各自独立。通过交互检查并不保证任意场景下都能达到某一帧率。
- Windows WebKit 测试环境缺少 Web Audio，音频功能保持静默。Chromium 与 Firefox 使用离线音频图验证了声道与释放，未播放到扬声器。
- 透明投影会混合前后表面。需要严格遮挡时请选择实体切片。Canvas 2D 对密集网格的渐变和弱光晕采用近似。
- 运行命令见 [README](../README.md)。原始记录位于 [results](./results/)。
