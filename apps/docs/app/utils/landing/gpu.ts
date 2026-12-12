import { draw, frame, init, surface } from 'vgpu'
import shader from './shaders/strands.wgsl'

export async function createStrands(canvas: HTMLCanvasElement, onLost: () => void) {
  // An adapter can be unavailable even when the browser exposes navigator.gpu.
  const gpu = await init().catch(() => undefined)
  if (!gpu) return
  if (!canvas.isConnected) {
    gpu.dispose()
    return
  }
  // Some software adapters submit frames but leave the browser's canvas transparent.
  const output = gpu.gpu.adapterInfo?.isFallbackAdapter ? canvas.getContext('bitmaprenderer') : null
  const dpr = output ? 1 : Math.min(2, window.devicePixelRatio)
  const buffer = output && new OffscreenCanvas(264 * dpr, 96 * dpr)
  const screen = surface(gpu, buffer ?? canvas, { size: [264 * dpr, 96 * dpr], clearColor: [0, 0, 0, 0] })
  const strands = draw(gpu, {
    shader,
    geometry: { topology: 'triangle-strip', vertexCount: 66 },
    instances: 20,
    blend: 'additive',
  })

  gpu.lost.then(() => {
    if (!gpu.disposed) onLost()
  })
  return {
    render(u: number, v: number) {
      strands.set({ signal: [0.4 + u * 0.4, 0.28 + v * 0.44, u, dpr] })
      frame(gpu, f => f.pass(screen, strands))
      if (output && buffer) output.transferFromImageBitmap(buffer.transferToImageBitmap())
    },
    dispose() {
      gpu.dispose()
    },
  }
}
