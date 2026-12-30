import type { BackendName4, RenderBackend4, Renderer4Options } from './index.js'

type Canvas = HTMLCanvasElement | OffscreenCanvas
type GL = WebGLRenderingContext | WebGL2RenderingContext
export class GLBackend implements RenderBackend4 {
  constructor(canvas: Canvas, gl: GL, modern: boolean)
  readonly name: 'WebGL 1' | 'WebGL 2'
  readonly canvas: Canvas
  readonly gl: GL
  readonly modern: boolean
  readonly lost: boolean
  readonly calls: number
  readonly count: number
  readonly floats: Float32Array
  readonly words: Uint32Array
  init(): void
  begin(width: number, height: number, pixelRatio: number): void
  reserve(floatCount: number): void
  vertex(x: number, y: number, rgba: number, u: number, v: number, length: number, r: number, glow: number): void
  line(x: number, y: number, x2: number, y2: number, color: number, opacity: number,
    width: number, glow: number, color2?: number): void
  triangle(x: number, y: number, x2: number, y2: number, x3: number, y3: number, color: number,
    opacity: number, color2?: number, color3?: number): void
  flush(): void
  dispose(): void
}
export class CanvasBackend implements RenderBackend4 {
  constructor(canvas: Canvas)
  readonly name: 'Canvas 2D'
  readonly canvas: Canvas
  readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  readonly calls: number
  begin(width: number, height: number, pixelRatio: number): void
  gradient(x: number, y: number, x2: number, y2: number, a: number, b: number): string | CanvasGradient
  line(x: number, y: number, x2: number, y2: number, color: number, opacity: number,
    width: number, glow: number, color2?: number): void
  triangle(x: number, y: number, x2: number, y2: number, x3: number, y3: number, color: number,
    opacity: number, color2?: number, color3?: number): void
  flush(): void
  dispose(): void
}
export function createBackend(canvas: Canvas, mode?: BackendName4, options?: Renderer4Options['contextAttributes']): GLBackend | CanvasBackend
