// 类型检查与最小可运行示例。使用包名、子路径和相对路径检验三种导入方式。
import {
  Camera4, GameLoop, Input, OBB4, Random, Renderer4, Replay4, Scene, Stage4, World4,
  cell24, createConvexQuery4, createSlicer4, rotation4, slicePlane4,
  spatialMix4, transformPoints4, validateStage4, vec4,
  type RenderStats4, type StageData4,
} from 'axiom4d'
import { createBackend } from 'axiom4d/backends'
import { Body4 } from 'axiom4d/physics'
import { project4 } from '../engine/index.js'

// 保留调用者传入的复用缓冲区类型。
const model = cell24()
const matrix = rotation4([0, 0, Math.PI / 3])
const out = new Float32Array(model.vertices.length)
const vertices: Float32Array = transformPoints4(model.vertices, matrix, null, out)
const projected: number[] | null = project4(vertices, 4, [0, 0, 0])
const section = createSlicer4(model).slice(0, vertices)
const tilted = slicePlane4(model, [1, 1, 0, 1], 0, vertices)
const hull = createConvexQuery4(model)
if (!projected || section.dimension !== 3 || tilted.dimension !== 3 || !hull.contains(vec4())) {
  throw new Error('Unexpected section')
}

// ECS 通过组件表按查询顺序推导回调参数，逻辑运行不需要 DOM。
type Components = { p: Float64Array, v: Float64Array, team: string }
const ecs = new Scene<Components>()
const random = new Random(7)
const id = ecs.create({ p: vec4(), v: vec4(0, 0, 0, random.range(1, 2)) })
ecs.set(id, 'team', 'A')
const moving = ecs.view('p', 'v')
ecs.addSystem((_scene, dt) => {
  moving.each((_entity, p, v) => { p[3] += v[3] * dt })
})
const loop = new GameLoop({ hz: 120, update: (dt, tick) => ecs.update(dt, tick) })
loop.step(12)
ecs.each(['team', 'p'], (_entity, team, p) => {
  if (team.toLowerCase() !== 'a' || p[3] < 0.1) throw new Error('Component query failed')
})
loop.dispose()
ecs.dispose()

// 物理 userData 可显式指定，也可由 add 的参数推导。
const world = new World4<{ name: string }>()
const actor = world.add(new Body4({ userData: { name: 'ship' } }))
actor.applyImpulse([0, 0, 0, 1])
world.add({ shape: 'box', mass: 0, position: vec4(0, 0, 0, 3), userData: { name: 'wall' } })
world.step()
const hit = world.sweepSphere(actor.position, actor.radius, [0, 0, 0, 5], { ignore: actor })
if (hit?.body.userData.name !== 'wall') throw new Error('Expected wall')

const gate = world.add({ shape: 'obb', matrix, position: vec4(0, 0, 0, -3), userData: { name: 'gate' } })
const shape: OBB4 = gate.obb
const collision = world.sweepOBB(shape, vec4(0, 0, 0, 6), { ignore: gate })
if (!collision || collision.body !== actor) throw new Error('Oriented sweep failed')
const mix = spatialMix4(actor.position, gate.position)
if (!Number.isFinite(mix.gain)) throw new Error('Invalid spatial mix')

const controls = new Input({ target: null }).set('KeyQ', true).poll()
const tape = new Replay4().record(controls)
const copy = Replay4.fromJSON(tape.toJSON())
if (!copy.play(controls.reset()) || !controls.pressed('KeyQ')) throw new Error('Replay failed')
controls.dispose()

const level: StageData4 = {
  gravity: [0, -9.81, 0, 0],
  objects: [
    { id: 'pilot', mesh: 'cell24', spin: [0, 0, 0.4, 0, 0, 0], body: { radius: 0.6 } },
    { id: 'ground', mesh: 'box4', halfExtents: [5, 0.25, 5, 4], position: [0, -2, 0, 0], body: { mass: 0 } },
  ],
}
const stage = Stage4.fromJSON(validateStage4(level))
stage.scene.view('transform', 'body').each((_entity, transform, body) => {
  if (body.userData === 'pilot') transform.spin[5] = 0.8
})
stage.step()
const saved: StageData4 = stage.toJSON()
stage.dispose()

// 浏览器调用 drawOnce(canvas) 即可绘制存档。此函数不会在 Node 中自动执行。
export function drawOnce(canvas: HTMLCanvasElement): RenderStats4 {
  const renderer = new Renderer4(canvas, { backend: createBackend(canvas, 'auto') })
  const input = new Input({ target: window, element: canvas, bindings: { jump: ['KeyW', 'Pad0'] } })
  const camera = new Camera4({ position: [0, 0, 1, 0] })
  const loaded = new Stage4(saved)
  try {
    input.poll(input.poll().snapshot())
    renderer.begin(camera).mesh(section, { vertexColor: (_i, w) => w > 0 ? 0x46eeee : 0x8755dd }).end()
    return loaded.render(renderer, camera, 1)
  } finally {
    input.dispose()
    loaded.dispose()
    renderer.dispose()
  }
}
