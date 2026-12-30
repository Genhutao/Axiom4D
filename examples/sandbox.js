// A complete interactive Stage4 example. The standalone build inlines this
// module, including all engine code, so the HTML works from a file:// URL.
import { Stage4, GameLoop, Random, Renderer4, tesseract, mixColor } from '../engine/index.js'

document.title = '四维物理沙盒 · Axiom 4D'
const icons = {
  brand: 'M12 1 22 6.5v11L12 23 2 17.5v-11L12 1Zm0 0v6m0 10v6M2 6.5l5.5 3M22 6.5l-5.5 3M7.5 9.5 12 7l4.5 2.5v5L12 17l-4.5-2.5zM2 17.5l5.5-3m9 0 5.5 3',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4 20 12 6 20Z',
  reset: 'M4 11a8 8 0 1 1 2 6M4 5v6h6',
  plus: 'M12 5v14M5 12h14',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  orbit: 'M16 5a8 8 0 1 0 4 7M16 2v4h-4M10 12l2-2 2 2-2 2z',
  focus: 'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M8 12h8m-4-4v8',
}
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
const style = document.createElement('style')
style.textContent = `
:root{color-scheme:dark;--line:#292b3b;--sub:#a4a7bc;--violet:#ad92ff;--aqua:#66e6ee}
*{box-sizing:border-box}
body{margin:0;background:#090b13;color:#f4f2ff;font:14px/1.5 system-ui,"Microsoft YaHei",sans-serif}
button,input{font:inherit}
button{color:inherit;cursor:pointer;border:1px solid #343546;background:#1a1c29;border-radius:9px;
 display:inline-flex;align-items:center;justify-content:center;gap:7px;height:39px;transition:background .15s,border-color .15s}
button:hover{background:#252739;border-color:#474963}
button:active{transform:translateY(1px)}
button:disabled{opacity:.55;cursor:default}
:focus-visible{outline:2px solid var(--aqua);outline-offset:3px}
svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.7}
header,.row,.brand,.readout,.metric,.hints,.controls{display:flex;align-items:center}
header{height:64px;justify-content:space-between;padding:0 26px;border-bottom:1px solid var(--line);background:#10111c}
.brand{gap:10px;font-size:17px;letter-spacing:1.6px;font-weight:750}
.brand svg{width:29px;height:31px;color:#b9a4ff;stroke-width:1.4}
.brand span{color:var(--violet)}
h1{font-size:15px;letter-spacing:1px;font-weight:550;margin:0 0 0 9px;padding-left:19px;border-left:1px solid #383948}
.readout{gap:18px;font-size:12px;color:var(--sub)}
.metric{gap:8px;white-space:nowrap}
.metric:before{content:'';width:6px;height:6px;border-radius:50%;background:var(--aqua);box-shadow:0 0 9px #66e6ee7a}
output,strong,.num,.ruler{font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
#save{height:33px;padding:0 12px;color:#dcdaef;background:transparent}
#save:hover{background:#26283b}
main{display:grid;grid-template-columns:minmax(0,1fr) 300px;height:calc(100vh - 64px);height:calc(100dvh - 64px)}
.arena{position:relative;isolation:isolate;min-height:240px;overflow:hidden;
 background:radial-gradient(ellipse at 52% 45%,#18182f 0%,#0e1020 45%,#090b13 83%)}
.arena:before{position:absolute;inset:0;content:'';background:radial-gradient(circle,#a097d926 .8px,transparent 1px);
 background-size:28px 28px;pointer-events:none;mask-image:radial-gradient(ellipse,#000 0%,#0005 83%)}
#viewport{display:block;width:100%;height:100%;position:absolute;inset:0;touch-action:none;cursor:grab}
#viewport:active{cursor:grabbing}
.stats{position:absolute;top:22px;left:26px;display:flex;gap:18px;color:var(--sub);font-size:12px;pointer-events:none}
.stats strong{font-size:17px;font-weight:500;margin-right:6px;color:#e6defe}
.stats strong#contacts{color:var(--aqua)}
#state{color:#efcf93}
.hints{position:absolute;left:50%;transform:translateX(-50%);bottom:22px;gap:9px;white-space:nowrap;
 color:#a4a7c0;font-size:12px;pointer-events:none}
.hints i{width:3px;height:3px;background:#666982;border-radius:50%}
.hints svg{height:16px;color:#c3b2ff}
#fit{position:absolute;right:20px;bottom:16px;width:36px;height:36px;color:#c2bed8;background:#151624ba}
aside{overflow:auto;border-left:1px solid var(--line);background:#11131f;padding:24px}
.row{justify-content:space-between}
h2,h3{margin:0;font-size:15px;font-weight:600;letter-spacing:.5px}
h3{font-size:14px}
.num{color:#aaa7bf;font-size:12px}
.controls{gap:9px;margin-top:16px}
.controls>button{flex:1}
.controls svg{color:#bfb5e6}
#pause svg{stroke-width:2.7}
.primary{width:100%;margin:10px 0;background:#b39bff;border-color:#b39bff;color:#181328;font-weight:650;height:42px}
.primary:hover{background:#c3b0ff}
#impulse{width:100%;color:var(--aqua);background:#14232e;border-color:#294654}
#impulse:hover{background:#1b3442}
section.group{border-top:1px solid var(--line);margin-top:24px;padding-top:22px}
.choices{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;padding:4px;margin:14px 0;
 border-radius:9px;background:#0b0d17;border:1px solid #252739}
.choices button{font-size:13px;height:30px;border-radius:6px;background:none;border-color:transparent;color:var(--sub)}
.choices button:hover{background:#1c1e30}
.choices button[aria-pressed=true]{color:#e3daff;background:#372c56;border-color:#574582}
label{font-size:12px;color:var(--sub)}
output{color:#c4aeff;font-size:13px}
#offset{color:var(--aqua)}
input[type=range]{cursor:pointer;display:block;width:100%;height:22px;margin:7px 0 0;accent-color:var(--violet);background:none}
#layer{accent-color:var(--aqua);margin-top:1px}
#all{font-size:12px;height:28px;padding:0 10px;color:var(--sub)}
#all[aria-pressed=true]{color:var(--aqua);border-color:#295263;background:#142931}
#distribution{display:block;width:100%;height:39px;margin:12px 0 4px}
.ruler{display:flex;justify-content:space-between;color:#9498b1;font-size:11px}
.note{font-size:12px;line-height:1.75;color:#999db9;margin:14px 0 0}
@media(max-height:700px) and (min-width:761px){
 aside{padding:17px 22px}section.group{margin-top:16px;padding-top:14px}.controls{margin-top:12px}
 .note{margin-top:8px}.choices{margin:10px 0}#distribution{height:30px}
}
@media(max-width:760px){
 header{height:54px;padding:0 15px}.brand{font-size:14px;gap:7px;letter-spacing:1px}.brand svg{width:24px;height:26px}
 h1{font-size:13px;margin-left:3px;padding-left:10px}.readout{gap:11px}#backend,#save span{display:none}
 #save{width:32px;padding:0}.metric{gap:6px}.metric:before{width:5px;height:5px}
 main{display:block;height:auto}.arena{height:48vh;height:48svh;min-height:280px;max-height:530px}
 aside{overflow:visible;border:0;border-top:1px solid var(--line);padding:16px 20px max(16px,env(safe-area-inset-bottom))}
 .stats{top:13px;left:16px;font-size:11px}.stats strong{font-size:14px}
 .hints{bottom:14px;font-size:11px}#fit{right:12px;bottom:9px;width:30px;height:30px}
 .controls{margin-top:11px}.actions{display:flex;gap:9px;margin-top:9px}.actions button{margin:0;height:39px}
 .groups{display:grid;grid-template-columns:1fr 1fr;gap:22px}
 section.group{margin-top:18px;padding-top:14px}.choices{margin:12px 0}.choices button{padding:0}
 #distribution{height:30px}.note{margin-top:8px}
}
@media(max-width:500px){
 .arena{height:clamp(258px,100vh - 517px,50vh);height:clamp(258px,100svh - 517px,50svh);min-height:258px}
 .groups{display:block}section.group{margin-top:13px;padding-top:13px}
 .choices{margin:10px 0;gap:3px;padding:3px}.choices button{height:27px}#distribution{height:28px;margin-top:6px}
 .hint-detail{display:none}.note{font-size:11px}input[type=range]{margin-top:3px}
}
@media(max-width:350px){.metric{display:none}.hints{letter-spacing:-.3px}}
`
document.head.append(style)
document.body.innerHTML = `
<header>
  <div class="brand">${icon('brand')}<div>AXIOM<span>4D</span></div><h1>物理沙盒</h1></div>
  <div class="readout">
    <span class="metric"><span id="backend"></span><span class="num" id="fps">— FPS</span></span>
    <button id="save" aria-label="导出场景" title="导出场景 JSON">${icon('export')}<span>导出场景</span></button>
  </div>
</header>
<main>
  <div class="arena">
    <canvas id="viewport" aria-label="四维物理沙盒，可拖动旋转或轻点施加冲量" tabindex="0"></canvas>
    <div class="stats">
      <span><strong id="count">0</strong>物体</span>
      <span><strong id="contacts">0</strong>碰撞 / 秒</span>
      <span id="state" role="status"></span>
    </div>
    <div class="hints">${icon('orbit')}拖动旋转<i></i>轻点施加冲量</div>
    <button id="fit" aria-label="复位视角" title="复位视角">${icon('focus')}</button>
  </div>
  <aside aria-label="模拟参数">
    <div class="row"><h2>模拟控制</h2><span class="num">120 Hz</span></div>
    <div class="controls">
      <button id="pause" aria-pressed="false" title="空格暂停或继续">${icon('pause')}暂停</button>
      <button id="reset" title="重置场景 (R)">${icon('reset')}重置</button>
    </div>
    <div class="actions">
      <button class="primary" id="add" title="添加随机物体 (A)">${icon('plus')}添加物体</button>
      <button id="impulse" title="向外推开物体 (P)">${icon('pulse')}施加冲量</button>
    </div>
    <div class="groups">
      <section class="group">
        <div class="row"><h3>重力方向</h3><output id="gravity">0.0</output></div>
        <div class="choices" role="group" aria-label="重力轴">
          ${['关','X','Y','Z','W'].map((axis, index) => '<button data-axis="' + (index === 0 ? 'off' : axis) +
            '" aria-pressed="' + (index === 0) + '">' + axis + '</button>').join('')}
        </div>
        <div class="row"><label for="strength">加速度</label><output id="acceleration" for="strength">−3.0</output></div>
        <input type="range" id="strength" min="-8" max="8" step="0.1" value="-3">
      </section>
      <section class="group">
        <div class="row">
          <h3><label for="layer" style="font:inherit;color:inherit">W 观察层</label></h3>
          <output id="offset" for="layer">0.00</output>
          <button id="all" aria-pressed="true">全部层</button>
        </div>
        <canvas id="distribution" aria-label="物体沿 W 轴的分布"></canvas>
        <input id="layer" type="range" min="-1.6" max="1.6" value="0" step="0.01">
        <div class="ruler"><span>−1.60</span><span>0</span><span>+1.60</span></div>
        <p class="note">移动滑块突出这一层附近的物体。<span class="hint-detail">远处物体会变暗，四维碰撞仍在进行。</span></p>
      </section>
    </div>
  </aside>
</main>`

const $ = id => document.getElementById(id)
const viewport = $('viewport')
const renderer = new Renderer4(viewport, { maxPixelRatio: 1.75 })
const cpu = renderer.backend === 'Canvas 2D'
$('backend').textContent = renderer.backend
const stage = new Stage4()
const camera = stage.camera
const bound = 1.6
const cage = tesseract(bound)
const bodies = []
const impulses = []
const palette = [0xc0a5ff, 0x6de9ed, 0xffbd95, 0x8fbaff, 0xe5a1f5]
const limit = cpu ? 44 : 88
const axes = Array.from(document.querySelectorAll('[data-axis]'))
const history = new Uint16Array(120)
const zero = new Float64Array(4)
const push = new Float64Array(4)
const layerPosition = new Float64Array(4)
const ribbon = $('distribution')
const mark = ribbon.getContext('2d')
let rng, axis, focusW, allLayers, paused, turn, contactRate, dirtyFit, density
let frameCount = 0, sampleSeconds = 0, lastRibbon = -1
let dragging = null

// A stationary hypercube is physically bounded by two thin boxes per axis.
function walls() {
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const p = [0, 0, 0, 0], h = [2, 2, 2, 2]
      p[i] = side * (bound + 0.05)
      h[i] = 0.05
      stage.add({ id: 'wall-' + i + '-' + side, mesh: 'box4', halfExtents: h, position: p,
        visible: false, body: { mass: 0, restitution: 0.97, friction: 0.06 } })
    }
  }
}

function addBody() {
  if (bodies.length >= limit) return
  const mesh = ['tesseract', 'crossPolytope4', 'simplex4', 'cell24'][rng.int(4)]
  const radius = rng.range(0.145, 0.245)
  const position = [0, 0, 0, 0]
  for (let attempt = 0; attempt < 48; attempt++) {
    for (let i = 0; i < 4; i++) position[i] = rng.range(-bound + radius, bound - radius)
    if (!allLayers) position[3] = Math.max(-bound + radius, Math.min(bound - radius, focusW))
    if (!stage.world.overlapSphere(position, radius * 1.1).length) break
  }
  const base = palette[bodies.length % palette.length]
  const cube = mesh === 'tesseract'
  const obj = stage.add({
    id: 'body-' + bodies.length, mesh, position, scale: cube ? radius * 0.76 : radius,
    spin: Array.from({ length: 6 }, () => rng.range(-0.65, 0.65)),
    rotation: Array.from({ length: 6 }, () => rng.range(-1.2, 1.2)),
    color: base, lineWidth: mesh === 'cell24' ? 0.85 : 1.35,
    faceOpacity: mesh === 'cell24' ? 0.055 : 0.115,
    lineOpacity: mesh === 'cell24' ? 0.67 : 0.92,
    glow: cpu ? 0 : 2.2, pointSize: mesh === 'cell24' ? 0 : 2.7,
    body: { velocity: Array.from({ length: 4 }, () => rng.range(-0.92, 0.92)),
      restitution: 0.97, friction: 0.04, damping: 0.008 },
  })
  const item = { obj, base, flash: 0.6 }
  bodies.push(item)
  $('count').textContent = bodies.length
  $('add').disabled = bodies.length >= limit
}

function setGravity(next) {
  axis = next
  const g = Number($('strength').value)
  stage.world.gravity.fill(0)
  if (axis !== 'off') stage.world.gravity['XYZW'.indexOf(axis)] = g
  for (const button of axes) button.setAttribute('aria-pressed', String(button.dataset.axis === axis))
  $('acceleration').textContent = g.toFixed(1)
  $('gravity').textContent = axis === 'off' ? '0.0' : (g < 0 ? '−' : '+') + axis
}

function setLayer(all) {
  allLayers = all
  focusW = Number($('layer').value)
  $('offset').textContent = (focusW > 0 ? '+' : '') + focusW.toFixed(2)
  $('all').setAttribute('aria-pressed', String(allLayers))
  lastRibbon = -1
}

function resetView() {
  camera.yaw = 0.53
  camera.pitch = 0.33
  camera.distance4 = 8.5
  camera.distance3 = 10
  dirtyFit = true
}

function reset() {
  stage.clear()
  bodies.length = impulses.length = 0
  rng = new Random(20261230)
  turn = contactRate = 0
  history.fill(0)
  $('contacts').textContent = 0
  $('strength').value = -3
  $('layer').value = 0
  setGravity('off')
  setLayer(true)
  resetView()
  walls()
  for (let i = 0; i < 18; i++) addBody()
  for (const item of bodies) item.flash = 0
}

// Project all 16 cage vertices once after each orbit/resize. This keeps even
// the nearest W corners visible, without requiring a particular aspect ratio.
const corner = new Float64Array(3)
function fit() {
  const w = renderer.width, h = renderer.height
  camera.offsetX = camera.offsetY = 0
  camera.zoom = 1
  camera.update(w, h)
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (let j = 0; j < cage.vertices.length; j += 4) {
    camera.project(cage.vertices.subarray(j, j + 4), corner)
    left = Math.min(left, corner[0]); right = Math.max(right, corner[0])
    top = Math.min(top, corner[1]); bottom = Math.max(bottom, corner[1])
  }
  camera.zoom = Math.min(w * 0.89 / (right - left), Math.max(40, h - 98) / (bottom - top))
  camera.offsetX = (w - left - right) * camera.zoom * 0.5
  camera.offsetY = (h - top - bottom) * camera.zoom * 0.5 + 3
  camera.update()
  dirtyFit = false
}

const layerCorners = new Float64Array(8 * 4)
const layerEdges = []
for (let i = 0; i < 8; i++) {
  for (let j = 0; j < 3; j++) {
    layerCorners[4 * i + j] = (i & (1 << j)) ? bound : -bound
    if (!(i & (1 << j))) layerEdges.push(i, i | (1 << j))
  }
}
const section = { vertices: layerCorners, edges: layerEdges }
const cageStyle = {
  lineWidth: 1.05, pointSize: 3, glow: cpu ? 0 : 1.8, faceOpacity: 0,
  vertexColor: (_, w) => w < 0 ? 0x8c7ec8 : 0x84bde7,
}
const layerStyle = { position: layerPosition, color: 0x66e6ee, lineWidth: 1.2,
  pointSize: 3.5, opacity: 0.65, glow: cpu ? 0 : 2.8 }
const gridA = new Float64Array(4), gridB = new Float64Array(4)
function drawCage() {
  // Reference grid on the XYZW chamber floor at the current W coordinate.
  gridA[1] = gridB[1] = -bound
  gridA[3] = gridB[3] = allLayers ? 0 : focusW
  for (let j = -5; j <= 5; j++) {
    const p = j * bound / 5
    gridA[0] = gridB[0] = p
    gridA[2] = -bound; gridB[2] = bound
    renderer.line(gridA, gridB, 0x9389d7, 0.24, 0.78)
    gridA[2] = gridB[2] = p
    gridA[0] = -bound; gridB[0] = bound
    renderer.line(gridA, gridB, 0x9389d7, 0.24, 0.78)
  }
  cageStyle.opacity = allLayers ? 0.46 : 0.18
  renderer.mesh(cage, cageStyle)
  if (!allLayers) {
    layerPosition[3] = focusW
    renderer.mesh(section, layerStyle)
  }
}

function impulse(origin) {
  for (const { obj } of bodies) {
    const p = obj.body.position
    let distance2 = 0
    for (let k = 0; k < 4; k++) {
      push[k] = p[k] - origin[k]
      distance2 += push[k] * push[k]
    }
    const k = 4.8 / (Math.sqrt(distance2) * (1 + distance2 * 0.24) + 0.05)
    for (let d = 0; d < 4; d++) push[d] *= k
    obj.body.applyImpulse(push)
    const speed = Math.hypot(...obj.body.velocity)
    if (speed > 7) for (let d = 0; d < 4; d++) obj.body.velocity[d] *= 7 / speed
  }
  impulses.push({ origin, start: stage.time })
  if (impulses.length > 4) impulses.shift()
  redraw()
}

function drawImpulses() {
  for (const pulse of impulses) {
    if (!camera.project(pulse.origin, corner)) continue
    const u = (stage.time - pulse.start) / 0.6
    const r = (0.06 + 2.4 * u) * corner[2]
    let x = corner[0] + r, y = corner[1]
    for (let j = 1; j <= 64; j++) {
      const angle = j * Math.PI / 32
      const px = corner[0] + Math.cos(angle) * r, py = corner[1] + Math.sin(angle) * r
      renderer.stroke(x, y, px, py, 0x66e6ee, 0.8 * (1 - u) ** 2, 1.5, cpu ? 0 : 3)
      x = px; y = py
    }
  }
}

function tick(dt) {
  contactRate -= history[turn]
  history[turn] = 0
  for (const item of bodies) item.flash = Math.max(0, item.flash - dt * 4)
  const contacts = stage.step(dt)
  for (const contact of contacts) {
    // Filter nearly stationary resting contacts from the impact meter.
    let velocity = 0
    for (let d = 0; d < 4; d++) velocity +=
      (contact.a.velocity[d] - contact.b.velocity[d]) * contact.normal[d]
    if (Math.abs(velocity) < 0.2) continue
    history[turn]++
    for (const body of [contact.a, contact.b]) {
      if (body.mass > 0) bodies[Number(body.userData.slice(5))].flash = 1
    }
  }
  contactRate += history[turn]
  turn = (turn + 1) % history.length
  while (impulses.length && stage.time - impulses[0].start > 0.6) impulses.shift()
}

function drawRibbon() {
  const width = ribbon.width / density, height = ribbon.height / density
  mark.setTransform(density, 0, 0, density, 0, 0)
  mark.clearRect(0, 0, width, height)
  const x = w => 8 + (w / bound + 1) * 0.5 * (width - 16)
  if (!allLayers) {
    mark.fillStyle = '#66e6ee17'
    mark.fillRect(x(focusW - 0.35), 0, x(0.7) - x(0), height)
    mark.fillStyle = '#66e6ee99'
    mark.fillRect(x(focusW) - 0.5, 0, 1, height)
  }
  for (let i = 0; i < bodies.length; i++) {
    const { obj, base } = bodies[i]
    mark.globalAlpha = Math.max(0.32, obj.material.opacity)
    mark.fillStyle = '#' + base.toString(16)
    mark.beginPath()
    mark.arc(x(obj.body.position[3]), height * ((i % 3) + 1) / 4, 2.65, 0, Math.PI * 2)
    mark.fill()
  }
  mark.globalAlpha = 1
  $('contacts').textContent = contactRate
  lastRibbon = stage.time
}

function paint(alpha, dt) {
  if (dirtyFit) fit()
  renderer.begin(camera)
  drawCage()
  for (const { obj, base, flash } of bodies) {
    const delta = (obj.body.position[3] - focusW) / 0.52
    obj.material.opacity = allLayers ? 1 : 0.075 + 0.925 * Math.exp(-delta * delta)
    obj.material.color = mixColor(base, 0xffffff, flash * 0.78)
  }
  stage.draw(renderer, alpha)
  drawImpulses()
  renderer.end()
  if (lastRibbon < 0 || stage.time - lastRibbon >= 0.05 || paused) drawRibbon()
  if (!paused && dt > 0) {
    frameCount++; sampleSeconds += dt
    if (sampleSeconds > 0.45) {
      $('fps').textContent = Math.round(frameCount / sampleSeconds) + ' FPS'
      frameCount = sampleSeconds = 0
    }
  }
}

const loop = new GameLoop({ hz: 120, update: tick, render: paint })
function redraw() { if (paused) paint(1, 0) }

function togglePause() {
  paused = !paused
  $('pause').setAttribute('aria-pressed', String(paused))
  $('pause').innerHTML = paused ? icon('play') + '继续' : icon('pause') + '暂停'
  $('state').textContent = paused ? '已暂停' : ''
  if (paused) {
    loop.pause()
    $('fps').textContent = '— FPS'
    redraw()
  } else loop.resume()
}

function resize() {
  renderer.resize(Math.max(1, viewport.clientWidth), Math.max(1, viewport.clientHeight))
  density = Math.min(2, window.devicePixelRatio || 1)
  ribbon.width = Math.max(1, Math.round(ribbon.clientWidth * density))
  ribbon.height = Math.max(1, Math.round(ribbon.clientHeight * density))
  lastRibbon = -1
  dirtyFit = true
  redraw()
}

$('pause').onclick = togglePause
$('reset').onclick = () => { reset(); redraw() }
$('fit').onclick = () => { resetView(); redraw() }
$('add').onclick = () => { addBody(); redraw() }
$('impulse').onclick = () => impulse(zero)
$('strength').oninput = () => setGravity(axis === 'off' ? 'Y' : axis)
for (const button of axes) button.onclick = () => setGravity(button.dataset.axis)
$('layer').oninput = () => { setLayer(false); redraw() }
$('all').onclick = () => { setLayer(!allLayers); redraw() }
$('save').onclick = () => {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(stage)], { type: 'application/json' }))
  link.href = url
  link.download = 'axiom4d-sandbox.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

window.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.tagName === 'INPUT') return
  if (event.code === 'Space' && event.target.tagName === 'BUTTON') return
  const action = { Space: 'pause', KeyA: 'add', KeyP: 'impulse', KeyR: 'reset' }[event.code]
  if (action) {
    event.preventDefault()
    $(action).click()
  }
})
viewport.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return
  dragging = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 }
  viewport.setPointerCapture(event.pointerId)
})
viewport.addEventListener('pointermove', event => {
  if (!dragging || dragging.id !== event.pointerId) return
  const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y
  dragging.distance += Math.hypot(dx, dy)
  dragging.x = event.clientX; dragging.y = event.clientY
  if (dragging.distance > 4) {
    camera.orbit(dx * 0.008, dy * 0.008)
    dirtyFit = true
    redraw()
  }
})
viewport.addEventListener('pointerup', event => {
  if (!dragging || dragging.id !== event.pointerId) return
  if (dragging.distance <= 4) {
    const rect = viewport.getBoundingClientRect()
    const p = camera.unproject(event.clientX - rect.left, event.clientY - rect.top, 0, allLayers ? 0 : focusW)
    if (p) impulse(p)
  }
  dragging = null
})
viewport.addEventListener('lostpointercapture', () => { dragging = null })
viewport.addEventListener('pointercancel', () => { dragging = null })
viewport.addEventListener('webglcontextrestored', redraw)
const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
observer?.observe(viewport)
observer?.observe(ribbon)
window.addEventListener('resize', resize)
window.addEventListener('pagehide', event => {
  if (event.persisted) return
  observer?.disconnect()
  window.removeEventListener('resize', resize)
  loop.dispose()
  stage.dispose()
  renderer.dispose()
})

paused = false
reset()
resize()
loop.start()
