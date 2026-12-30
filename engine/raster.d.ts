import type { SolidBackend4 } from './index.js'

export class SoftwareRaster implements SolidBackend4 {
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas)
  readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  readonly image: ImageData | null
  readonly width: number
  readonly height: number
  readonly pixels: Uint32Array | null
  readonly depth: Float32Array | null
  begin(width: number, height: number): void
  draw(buffer: Float32Array, count: number): void
  end(): void
  dispose(): void
}
