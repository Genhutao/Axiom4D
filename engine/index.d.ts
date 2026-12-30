/** Axiom4D · 从左至右为 X、Y、Z、W。矩阵按列存储，角度单位为弧度。 */
export type Numbers = ArrayLike<number>
export type FloatBuffer = number[] | Float32Array | Float64Array
export const PLANES4: readonly ['XY', 'XZ', 'XW', 'YZ', 'YW', 'ZW']
export type Plane4 = typeof PLANES4[number]

export function vec4(x?: number, y?: number, z?: number, w?: number): Float64Array
export function add4<T extends FloatBuffer = Float64Array>(a: Numbers, b: Numbers, out?: T): T
export function sub4<T extends FloatBuffer = Float64Array>(a: Numbers, b: Numbers, out?: T): T
export function scale4<T extends FloatBuffer = Float64Array>(v: Numbers, factor: number, out?: T): T
export function dot4(a: Numbers, b: Numbers): number
export function length4(v: Numbers): number
export function normalize4<T extends FloatBuffer = Float64Array>(v: Numbers, out?: T): T
export function cross4<T extends FloatBuffer = Float64Array>(a: Numbers, b: Numbers, c: Numbers, out?: T): T
export function mat4<T extends FloatBuffer = Float64Array>(out?: T): T
export function transpose4<T extends FloatBuffer = Float64Array>(m: Numbers, out?: T): T
export function multiply4<T extends FloatBuffer = Float64Array>(a: Numbers, b: Numbers, out?: T): T
export function rotatePlane4<T extends FloatBuffer = Float64Array>(
  matrix: Numbers, i: number, j: number, angle: number, out?: T,
): T
/** 依次为 XY、XZ、XW、YZ、YW、ZW，缺省角度按零处理。 */
export function rotation4<T extends FloatBuffer = Float64Array>(
  angles?: ArrayLike<number | undefined>, out?: T,
): T
export function transform4<T extends FloatBuffer = Float64Array>(m: Numbers, p: Numbers, out?: T): T
export function transformPoints4<T extends FloatBuffer = Float64Array>(
  vertices: Numbers, m: Numbers, translation?: Numbers | null, out?: T,
): T
export function planeFrame4<T extends FloatBuffer = Float64Array>(normal: Numbers, out?: T): T
/** 投影到 W=0，近裁剪面之外返回 null。 */
export function project4<T extends FloatBuffer = Float64Array>(
  point: Numbers, distance?: number, out?: T, near?: number,
): T | null
export function projectSegment4<T extends FloatBuffer = Float64Array>(
  a: Numbers, b: Numbers, distance?: number, out?: T, near?: number,
): T | null

export interface Polytope4 {
  vertices: Float64Array
  edges: Uint32Array
  faces: number[][]
  cells: number[][]
  cellFaces: number[][]
  cellEdges: number[][]
}

export function polytope4(vertices: Numbers, cells: ArrayLike<Numbers>): Polytope4
export function box4(halfExtents?: Numbers): Polytope4
export function tesseract(halfSize?: number): Polytope4
export function duoprism4(p?: number, q?: number, radiusXY?: number, radiusZW?: number): Polytope4
export function extrude4(vertices3: Numbers, faces3: readonly Numbers[], halfDepth?: number): Polytope4
export function simplex4(radius?: number): Polytope4
export function crossPolytope4(radius?: number): Polytope4
export function cell24(radius?: number): Polytope4
export function cell120(radius?: number): Polytope4
export function cell600(radius?: number): Polytope4

export interface Section4 {
  /** -1 为空，0、1、2、3 分别表示点、线段、多边形和多面体。 */
  dimension: -1 | 0 | 1 | 2 | 3
  /** 连续排列的 XYZ 三元组。 */
  vertices: Float64Array
  edges: Uint32Array
  triangles: Uint32Array
  faces: number[][]
}
export interface PlaneSection4 extends Section4 {
  frame: Float64Array
  offset: number
}
export interface Slicer4 {
  /** 返回值与缓冲区在下次调用时复用。持久化切片请调用 slice4。 */
  slice(w?: number, vertices?: Numbers): Section4
}
export function createSlicer4(mesh: Polytope4): Slicer4
export function slice4(mesh: Polytope4, w?: number, vertices?: Numbers): Section4
export function slicePlane4(mesh: Polytope4, normal: Numbers, offset?: number, vertices?: Numbers): PlaneSection4
export interface ConvexHit4 {
  distance: number
  point: Float64Array
  normal: Float64Array
  cell: number
  inside: boolean
}
export interface ConvexQuery4 {
  contains(point: Numbers): boolean
  /** 从凸体内部出发时返回出口。 */
  raycast(origin: Numbers, direction: Numbers, maxDistance?: number): ConvexHit4 | null
}
export function createConvexQuery4(mesh: Polytope4, vertices?: Numbers): ConvexQuery4

export interface Camera4Options<P extends Numbers = Numbers> {
  position?: P
  view?: Numbers | null
  yaw?: number
  pitch?: number
  distance4?: number
  distance3?: number
  near4?: number
  near3?: number
  orthographic?: boolean
  zoom?: number
  offsetX?: number
  offsetY?: number
}
export class Camera4<P extends Numbers = Float64Array> {
  constructor(options?: Camera4Options<P>)
  position: P
  view: Numbers | null
  yaw: number
  pitch: number
  distance4: number
  distance3: number
  near4: number
  near3: number
  orthographic: boolean
  zoom: number
  offsetX: number
  offsetY: number
  readonly width: number
  readonly height: number
  readonly cx: number
  readonly cy: number
  readonly scale: number
  readonly focal: number
  readonly xx: number
  readonly xz: number
  readonly yx: number
  readonly yy: number
  readonly yz: number
  readonly zx: number
  readonly zy: number
  readonly zz: number
  readonly k: number
  update(width?: number, height?: number): this
  toClip(x: number, y: number, z: number, w: number, out: FloatBuffer, offset?: number): number
  visible(clip: Numbers, offset?: number): boolean
  /** 返回 [屏幕 X, 屏幕 Y, 像素比例]，不可见时为 null。 */
  project<T extends FloatBuffer = Float64Array>(point: Numbers, out?: T): T | null
  unproject<T extends FloatBuffer = Float64Array>(x: number, y: number, depth?: number, w?: number, out?: T): T | null
  orbit(dx: number, dy: number): this
}
export function clipSegment(camera: Camera4<Numbers>, data: Numbers, i: number, j: number, interval: FloatBuffer): boolean

/** 颜色采用 0xRRGGBB。 */
export function mixColor(a: number, b: number, t: number): number
export interface RenderGeometry4 {
  vertices: Numbers
  dimension?: number
  edges?: Numbers
  faces?: readonly Numbers[]
  triangles?: Numbers
}
export interface Material4 {
  color: number
  opacity: number
  lineWidth: number
  lineOpacity: number
  faceOpacity: number
  pointSize: number
  glow: number
}
export interface MeshOptions4 extends Partial<Material4> {
  matrix?: Numbers
  position?: Numbers
  scale?: number
  stride?: 3 | 4
  vertexColor?: (index: number, viewW: number, worldVertices: Float64Array, offset: number) => number
  pointColor?: number
  highlight?: boolean
}
export interface RenderStats4 {
  calls: number
  meshes: number
  vertices: number
  lines: number
  triangles: number
  points: number
}
export interface CanvasLike4 {
  width: number
  height: number
  readonly clientWidth?: number
  readonly clientHeight?: number
}
export interface RenderBackend4 {
  readonly name: string
  readonly calls: number
  begin(width: number, height: number, pixelRatio: number): void
  line(x: number, y: number, x2: number, y2: number, color: number, opacity: number,
    width: number, glow: number, color2: number): void
  triangle(x: number, y: number, x2: number, y2: number, x3: number, y3: number, color: number,
    opacity: number, color2: number, color3: number): void
  flush(): void
  dispose(): void
}
export type BackendName4 = 'auto' | 'webgl2' | 'webgl' | 'canvas'
export interface Renderer4Options {
  backend?: BackendName4 | RenderBackend4
  maxPixelRatio?: number
  contextAttributes?: {
    alpha?: boolean
    antialias?: boolean
    depth?: boolean
    desynchronized?: boolean
    failIfMajorPerformanceCaveat?: boolean
    powerPreference?: 'default' | 'high-performance' | 'low-power'
    premultipliedAlpha?: boolean
    preserveDrawingBuffer?: boolean
    stencil?: boolean
    xrCompatible?: boolean
  }
}
export class Renderer4<C extends CanvasLike4 = CanvasLike4> {
  constructor(canvas: C, options?: Renderer4Options)
  readonly canvas: C
  readonly backend: string
  readonly driver: RenderBackend4
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
  readonly stats: RenderStats4
  maxPixelRatio: number
  camera: Camera4<Numbers>
  readonly world: Float64Array
  readonly clip: Float64Array
  readonly screen: Float64Array
  readonly colors: Uint32Array
  readonly valid: Uint8Array
  resize(width: number, height: number, pixelRatio?: number): this
  begin(camera?: Camera4<Numbers>): this
  end(): RenderStats4
  stroke(x: number, y: number, x2: number, y2: number, color: number, opacity?: number,
    width?: number, glow?: number, color2?: number): void
  dot(x: number, y: number, radius: number, color: number, opacity?: number, glow?: number): void
  triangle(x: number, y: number, x2: number, y2: number, x3: number, y3: number, color: number,
    opacity?: number, color2?: number, color3?: number): void
  line(a: Numbers, b: Numbers, color: number, opacity?: number, width?: number, glow?: number, color2?: number): void
  mesh(geometry: RenderGeometry4, options?: MeshOptions4): this
  dispose(): void
}

/** 结构化接口允许在没有浏览器 DOM 类型的环境中运行。 */
export interface EventSource4 {
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}
export interface GameLoopOptions<FrameId = number> {
  hz?: number
  maxSteps?: number
  maxFrame?: number
  update?: (dt: number, tick: number) => void
  render?: (alpha: number, elapsed: number) => void
  requestFrame?: (fn: (timestampMs: number) => void) => FrameId
  cancelFrame?: (id: FrameId) => void
  visibility?: (EventSource4 & { readonly hidden?: boolean }) | null
}
export class GameLoop<FrameId = number> {
  constructor(options?: GameLoopOptions<FrameId>)
  readonly hz: number
  readonly dt: number
  maxSteps: number
  maxFrame: number
  update: (dt: number, tick: number) => void
  render: (alpha: number, elapsed: number) => void
  readonly tick: number
  readonly alpha: number
  readonly droppedTime: number
  readonly running: boolean
  readonly paused: boolean
  readonly disposed: boolean
  readonly time: number
  start(): this
  pause(): this
  resume(): this
  stop(): this
  dispose(): void
  /** 手动执行 count 个逻辑帧，不触发渲染。 */
  step(count?: number): this
  /** 按真实秒数推进，返回实际完成的逻辑帧数。 */
  advance(seconds: number): number
}
export class Random {
  constructor(seed?: number)
  state: number
  nextU32(): number
  next(): number
  range(min: number, max: number): number
  int(limit: number): number
}

export type ComponentName<C extends object> = Extract<keyof C, string>
export type ComponentValues<C extends object, K extends readonly ComponentName<C>[]> = {
  -readonly [I in keyof K]: C[K[I]]
}
export interface SceneView<Values extends unknown[]> {
  each(fn: (entity: number, ...values: Values) => void): number
}
export type SceneUpdate<C extends object> = (scene: Scene<C>, dt: number, tick: number) => void
export interface SceneSystem<C extends object> {
  start?(scene: Scene<C>): void
  update: SceneUpdate<C>
  stop?(scene: Scene<C>): void
}
/** 给出组件表类型后，view 和 each 会按查询顺序推导参数类型。 */
export class Scene<C extends object = Record<string, unknown>> {
  tick: number
  readonly size: number
  readonly disposed: boolean
  create(components?: Partial<C>): number
  has(entity: number, name?: ComponentName<C>): boolean
  get<K extends ComponentName<C>>(entity: number, name: K): C[K] | undefined
  set<K extends ComponentName<C>>(entity: number, name: K, value: C[K]): boolean
  remove(entity: number, name: ComponentName<C>): boolean
  destroy(entity: number): boolean
  clear(): void
  view<K extends ComponentName<C>[]>(...names: K): SceneView<ComponentValues<C, K>>
  each<K extends ComponentName<C>>(name: K, fn: (entity: number, value: C[K]) => void): number
  each<K extends ComponentName<C>[]>(names: readonly [...K], fn: (entity: number, ...values: ComponentValues<C, K>) => void): number
  addSystem(system: SceneSystem<C> | SceneUpdate<C>, order?: number): () => boolean
  update(dt: number, tick?: number): void
  dispose(): void
}

export interface PointerSample {
  x: number
  y: number
  dx: number
  dy: number
  wheelX: number
  wheelY: number
  pressure: number
}
export interface InputFrame {
  values: [string, number][]
  pressed: string[]
  released: string[]
  pointer: PointerSample
}
export interface GamepadSample {
  readonly connected?: boolean
  readonly axes?: Numbers
  readonly buttons?: ArrayLike<{ readonly value?: number, readonly pressed?: boolean }>
}
export interface InputOptions {
  target?: EventSource4 | null
  element?: EventSource4 | null
  bindings?: Record<string, string | Iterable<string>>
  preventDefault?: boolean
  deadzone?: number
  gamepad?: number
  getGamepads?: (() => ArrayLike<GamepadSample | null> | null | undefined) | null
}
export class Input {
  constructor(options?: InputOptions)
  deadzone: number
  gamepad: number
  readonly pointer: PointerSample
  readonly disposed: boolean
  bind(name: string, codes: string | Iterable<string>): this
  set(code: string, value: number | boolean): this
  value(name: string): number
  down(name: string): boolean
  pressed(name: string): boolean
  released(name: string): boolean
  axis(negative: string, positive: string): number
  poll(frame?: InputFrame): this
  snapshot(): InputFrame
  reset(): this
  dispose(): void
}

export interface Body4Options<Data = unknown> {
  shape?: 'sphere' | 'box' | 'obb'
  /** 仅定向超盒采用此正交矩阵。 */
  matrix?: Numbers
  radius?: number
  halfExtents?: Numbers
  position?: Numbers
  velocity?: Numbers
  /** 质量为零表示静态，kinematic 为 true 时按指定速度运动。 */
  mass?: number
  kinematic?: boolean
  restitution?: number
  friction?: number
  damping?: number
  gravityScale?: number
  sensor?: boolean
  group?: number
  mask?: number
  enabled?: boolean
  ccd?: 'auto' | boolean
  userData?: Data
}
export class Body4<Data = unknown> {
  constructor(options?: Body4Options<Data>)
  readonly id: number
  readonly shape: 'sphere' | 'box' | 'obb'
  readonly obb: OBB4 | null
  readonly matrix: Float64Array | null
  radius: number
  readonly halfExtents: Float64Array
  readonly position: Float64Array
  readonly previousPosition: Float64Array
  readonly velocity: Float64Array
  readonly force: Float64Array
  mass: number
  readonly invMass: number
  readonly kinematic: boolean
  restitution: number
  friction: number
  damping: number
  gravityScale: number
  sensor: boolean
  group: number
  mask: number
  enabled: boolean
  ccd: 'auto' | boolean
  userData: Data
  teleport(position: Numbers): this
  setOrientation(matrix: Numbers): this
  applyImpulse(impulse: Numbers): this
  applyForce(force: Numbers): this
  interpolate<T extends FloatBuffer = Float64Array>(alpha: number, out?: T): T
}
export interface World4Options {
  gravity?: Numbers
  fixedDt?: number
  maxSubsteps?: number
  iterations?: number
  /** 单个动态刚体在一个逻辑步中允许的连续响应批次数。 */
  maxEvents?: number
  /** 同时允许的未处理命中预测数。 */
  maxPendingEvents?: number
  bounceThreshold?: number
  slop?: number
}
export interface PhysicsStats4 {
  steps: number
  candidates: number
  contacts: number
  ccdPasses: number
  ccdBatches: number
  ccdImpacts: number
  ccdQueuePeak: number
  ccdDiscarded: number
  ccdOverflows: number
  ccdQueueOverflows: number
  ccdClippedTime: number
  droppedTime: number
}
export interface Contact4<Data = unknown> {
  a: Body4<Data>
  b: Body4<Data>
  /** 从 a 指向 b。 */
  normal: Float64Array
  depth: number
  sensor: boolean
  time: number
  continuous: boolean
}
export interface QueryOptions4<Data = unknown> {
  ignore?: Body4<Data> | null
  includeSensors?: boolean
  mask?: number
  filter?: ((body: Body4<Data>) => boolean) | null
}
export interface CastHit4<Data = unknown> {
  body: Body4<Data>
  center: Float64Array
  point: Float64Array
  /** 从目标表面指向探测体。 */
  normal: Float64Array
  distance: number
  fraction: number
  depth: number
}
export type BoxCastHit4<Data = unknown> = Omit<CastHit4<Data>, 'point'>
export type OrientedBody4<Data = unknown> = Body4<Data> & {
  readonly shape: 'obb'
  readonly obb: OBB4
  readonly matrix: Float64Array
}
export class World4<Data = unknown> {
  constructor(options?: World4Options)
  readonly gravity: Float64Array
  fixedDt: number
  maxSubsteps: number
  iterations: number
  maxEvents: number
  maxPendingEvents: number
  bounceThreshold: number
  slop: number
  time: number
  readonly accumulator: number
  readonly bodies: readonly Body4<Data>[]
  /** 每次 step 或 advance 复用记录。 */
  readonly contacts: readonly Contact4<Data>[]
  readonly stats: PhysicsStats4
  add<T extends Data = Data>(options: Body4Options<T> & { shape: 'obb' }): OrientedBody4<T>
  add<T extends Data = Data>(options?: Body4Options<T> | Body4<T>): Body4<T>
  remove(body: Body4<Data>): boolean
  clear(): void
  step(dt?: number): readonly Contact4<Data>[]
  /** 固定步进，返回介于 0 和 1 之间的插值系数。 */
  advance(realDt: number): number
  raycast(origin: Numbers, direction: Numbers, maxDistance?: number, options?: QueryOptions4<Data>): CastHit4<Data> | null
  sweepSphere(origin: Numbers, radius: number, delta: Numbers, options?: QueryOptions4<Data>): CastHit4<Data> | null
  overlapSphere(center: Numbers, radius: number, options?: QueryOptions4<Data>): Body4<Data>[]
  overlapBox(center: Numbers, halfExtents: Numbers, options?: QueryOptions4<Data>): Body4<Data>[]
  overlapOBB(box: OBB4, options?: QueryOptions4<Data>): Body4<Data>[]
  sweepOBB(box: OBB4, delta: Numbers, options?: QueryOptions4<Data>): BoxCastHit4<Data> | null
}

export interface Transform4Options {
  position?: Numbers
  rotation?: Numbers
  previousPosition?: Numbers
  previousRotation?: Numbers
  spin?: Numbers
  scale?: number
}
export interface TransformSnapshot4 {
  position: number[]
  rotation: number[]
  previousPosition: number[]
  previousRotation: number[]
  spin: number[]
  scale: number
}
export class Transform4 {
  constructor(options?: Transform4Options)
  readonly position: Float64Array
  readonly rotation: Float64Array
  readonly previousPosition: Float64Array
  readonly previousRotation: Float64Array
  readonly spin: Float64Array
  readonly displayPosition: Float64Array
  readonly matrix: Float64Array
  scale: number
  teleport(position: Numbers): this
  snapshot(): this
  advance(dt: number): this
  sample(alpha?: number): this
  toJSON(): TransformSnapshot4
}

export type StageMesh4 = 'tesseract' | 'box4' | 'simplex4' | 'crossPolytope4' | 'cell24' | 'cell120' | 'cell600'
type BodyProperties4 = Omit<Body4Options, 'shape' | 'radius' | 'halfExtents' | 'position' | 'userData' | 'velocity' | 'matrix'>
export type StageBodyData4 = BodyProperties4 & { velocity?: Numbers, force?: Numbers } & (
  { shape?: 'sphere', radius?: number, halfExtents?: never } |
  { shape?: 'box' | 'obb', halfExtents?: Numbers, radius?: never }
)
export type StageObjectData4 = Transform4Options & Partial<Material4> & {
  id: string
  visible?: boolean
  body?: StageBodyData4 | null
} & (
  { mesh?: Exclude<StageMesh4, 'box4'>, halfExtents?: never } |
  { mesh: 'box4', halfExtents?: Numbers }
)
export interface StageData4 {
  version?: 1
  tick?: number
  time?: number
  gravity?: Numbers
  camera?: Camera4Options
  objects?: readonly StageObjectData4[]
}
export type BodySnapshot4 = Required<BodyProperties4> & { velocity: number[], force: number[] } & (
  { shape: 'sphere', radius: number } | { shape: 'box' | 'obb', halfExtents: number[] }
)
export type StageObjectSnapshot4 = TransformSnapshot4 & Material4 & {
  id: string
  visible: boolean
  body: BodySnapshot4 | null
} & (
  { mesh: Exclude<StageMesh4, 'box4'> } | { mesh: 'box4', halfExtents: number[] }
)
export interface StageSnapshot4 {
  version: 1
  tick: number
  time: number
  gravity: number[]
  camera: Required<Camera4Options<number[]>> & { view: number[] | null }
  objects: StageObjectSnapshot4[]
}
export interface StageComponents4 {
  [name: string]: unknown
  id: string
  transform: Transform4
  material: Material4
  geometry: Polytope4
  body: Body4<string>
}
export interface StageObject4 {
  readonly id: string
  readonly mesh: StageMesh4
  readonly entity: number
  readonly halfExtents?: number[]
  visible: boolean
  readonly transform: Transform4
  readonly material: Material4
  readonly geometry: Polytope4
  readonly body: Body4<string> | null
}
export interface MeshSink4 {
  mesh(geometry: Polytope4, options: MeshOptions4): unknown
}
export interface StageRenderer4<T> extends MeshSink4 {
  begin(camera: Camera4<Numbers>): unknown
  end(): T
}
/** 解析并检查输入，失败时抛出异常。输出是补全默认字段的独立快照。 */
export function validateStage4(data: unknown): StageSnapshot4
export class Stage4 implements Iterable<StageObject4> {
  constructor(data?: StageData4 | string)
  static fromJSON(data: StageData4 | string): Stage4
  readonly scene: Scene<StageComponents4>
  readonly world: World4<string>
  readonly camera: Camera4
  readonly size: number
  readonly tick: number
  readonly time: number
  readonly disposed: boolean
  [Symbol.iterator](): IterableIterator<StageObject4>
  get(id: string): StageObject4 | undefined
  add(data: StageObjectData4): StageObject4
  remove(id: string): boolean
  step(dt?: number): readonly Contact4<string>[]
  draw(renderer: MeshSink4, alpha?: number): this
  render<T>(renderer: StageRenderer4<T>, camera?: Camera4<Numbers>, alpha?: number): T
  toJSON(): StageSnapshot4
  clear(): void
  dispose(): void
}

export interface OBB4Options {
  center?: Numbers
  halfExtents?: Numbers
  /** 正交矩阵的四个列向量为超盒的四个局部轴。 */
  matrix?: Numbers
}
export interface OBBContact4 {
  /** 从定向超盒指向被查询的几何体。 */
  normal: Float64Array
  depth: number
}
export interface OBBSweep4 extends OBBContact4 {
  center: Float64Array
  fraction: number
  distance: number
}
export interface OBBCastHit4 extends OBBSweep4 {
  body: OBB4
  point: Float64Array
}
/** 独立的定向超盒窄阶段。扫掠期间朝向和尺寸保持不变。 */
export class OBB4 {
  constructor(options?: OBB4Options)
  readonly center: Float64Array
  readonly halfExtents: Float64Array
  readonly matrix: Float64Array
  setOrientation(matrix: Numbers): this
  setHalfExtents(halfExtents: Numbers): this
  /** 返回外包轴对齐超盒的四个半边长。 */
  bounds<T extends FloatBuffer = Float64Array>(out?: T): T
  contains(point: Numbers): boolean
  closestPoint<T extends FloatBuffer = Float64Array>(point: Numbers, out?: T): T
  support<T extends FloatBuffer = Float64Array>(direction: Numbers, out?: T): T
  intersects(other: OBB4): boolean
  intersect(other: OBB4): OBBContact4 | null
  intersectSphere(center: Numbers, radius: number): OBBContact4 | null
  sweepBox(movingBox: OBB4, delta: Numbers): OBBSweep4 | null
  raycast(origin: Numbers, direction: Numbers, maxDistance?: number): OBBCastHit4 | null
  sweepSphere(origin: Numbers, radius: number, delta: Numbers): OBBCastHit4 | null
}

export interface ReplayData {
  version: 1
  hz: number
  seed: number
  runs: { count: number, frame: InputFrame }[]
}
export class Replay4 {
  constructor(options?: { hz?: number, seed?: number })
  static fromJSON(data: ReplayData | string): Replay4
  readonly hz: number
  readonly seed: number
  readonly length: number
  readonly position: number
  readonly runCount: number
  readonly done: boolean
  record(input: Input): this
  play(input: Input): boolean
  seek(tick?: number): this
  createLoop(input: Input, update: (dt: number, tick: number) => void, render?: (alpha: number, frameDt: number) => void): GameLoop
  toJSON(): ReplayData
}

/** 有 DOM 定义时自动得到平台的 Web Audio 类型，纯 Node 工程仍可导入。 */
type PlatformAudio<Name extends string> = typeof globalThis extends Record<Name, { prototype: infer T }> ? T : unknown
export interface SpatialMix4 { gain: number, pan: number }
export function spatialMix4(source: Numbers, listener: Numbers, right?: Numbers, range?: number, wScale?: number): SpatialMix4
export interface AudioVoice4 {
  readonly ended: boolean
  setPosition(position: Numbers): void
  stop(): void
}
export interface AudioBus4Options {
  volume?: number
  range?: number
  wScale?: number
  maxVoices?: number
  context?: PlatformAudio<'AudioContext'>
}
export interface AudioPlayOptions4 {
  volume?: number
  rate?: number
  loop?: boolean
}
export class AudioBus4 {
  constructor(options?: AudioBus4Options)
  readonly enabled: boolean
  readonly available: boolean
  readonly muted: boolean
  readonly volume: number
  readonly activeVoices: number
  enable(): Promise<boolean>
  setMuted(muted: boolean): this
  setVolume(volume: number): this
  setListener(position: Numbers, right?: Numbers): this
  decode(bytes: ArrayBuffer): Promise<PlatformAudio<'AudioBuffer'> | null>
  play(buffer: PlatformAudio<'AudioBuffer'>, position?: Numbers, options?: AudioPlayOptions4): AudioVoice4 | null
  effect(name: string, position?: Numbers): AudioVoice4 | null
  stopAll(): void
  dispose(): Promise<void>
}

export interface SolidBackend4 {
  begin(width: number, height: number): void
  /** 每个顶点包含 4 个齐次裁剪坐标和 3 个颜色分量。 */
  draw(buffer: Float32Array, vertexCount: number): void
  end(): void
  dispose(): void
}
export interface SolidRenderer4Options {
  backend?: BackendName4 | SolidBackend4
  maxPixelRatio?: number
  slice?: number
  far?: number
  ambient?: number
}
export type SolidMeshOptions4 = Pick<MeshOptions4, 'position' | 'scale' | 'color' | 'opacity'> & {
  matrix?: Numbers | null
}
export class SolidRenderer4<C extends CanvasLike4 = CanvasLike4> implements StageRenderer4<RenderStats4> {
  constructor(canvas: C, options?: SolidRenderer4Options)
  readonly canvas: C
  readonly backend: 'custom' | 'WebGL 2' | 'WebGL 1' | 'Canvas 2D'
  readonly driver: SolidBackend4
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
  readonly stats: RenderStats4
  camera: Camera4<Numbers>
  maxPixelRatio: number
  slice: number
  far: number
  ambient: number
  resize(width: number, height: number, ratio?: number): this
  begin(camera?: Camera4<Numbers>): this
  mesh(geometry: Polytope4, options?: SolidMeshOptions4): this
  section(part: { vertices: Numbers, triangles: Numbers }, color?: number): this
  flush(): void
  end(): RenderStats4
  dispose(): void
}
