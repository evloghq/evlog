import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { wgslVitePlugin } from '@vgpu/wgsl/loader-vite'
import { afterEach, expect, it, vi } from 'vitest'
import { createStrands } from '../app/utils/landing/gpu'

const { init, draw, frame } = vi.hoisted(() => ({ init: vi.fn(), draw: vi.fn(), frame: vi.fn() }))
vi.mock('vgpu', () => ({ init, draw, frame, surface: vi.fn() }))
vi.mock('../app/utils/landing/shaders/strands.wgsl', () => ({ default: {} }))
vi.mock('../config/content-dates', () => ({ readContentCommitDates: () => ({}) }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('transforms the menu shader with the loader registered in Nuxt', async () => {
  vi.stubGlobal('defineNuxtConfig', (config: unknown) => config)
  const { default: config } = await import('../nuxt.config')
  const plugins = config.vite!.plugins as ReturnType<typeof wgslVitePlugin>[]
  const loader = plugins.find(plugin => plugin.name === '@vgpu/wgsl')!
  const path = resolve(import.meta.dirname, '../app/utils/landing/shaders/strands.wgsl')
  const result = await loader.transform.call({ addWatchFile: vi.fn() }, readFileSync(path, 'utf8'), path)
  expect(result?.code).toContain('export default')
  expect(result?.code).toContain('vs_main')
  expect(result?.code).toContain('fs_main')
})

it('keeps the SVG fallback when the browser rejects the adapter', async () => {
  init.mockRejectedValueOnce(new Error('No adapter'))
  expect(await createStrands({ isConnected: true } as HTMLCanvasElement, vi.fn())).toBeUndefined()
  expect(draw).not.toHaveBeenCalled()
})

it('releases the device if the menu disappeared during initialization', async () => {
  const dispose = vi.fn()
  init.mockResolvedValueOnce({ dispose })
  const canvas = { isConnected: true }
  const pending = createStrands(canvas as HTMLCanvasElement, vi.fn())
  canvas.isConnected = false
  expect(await pending).toBeUndefined()
  expect(dispose).toHaveBeenCalledOnce()
  expect(draw).not.toHaveBeenCalled()
})

it.each(['before', 'after'])('handles device loss %s renderer disposal', async (when) => {
  vi.stubGlobal('window', { devicePixelRatio: 2 })
  const onLost = vi.fn()
  const lost = Promise.withResolvers<void>()
  const device = {
    gpu: {},
    lost: lost.promise,
    disposed: false,
    dispose: vi.fn(() => {
      device.disposed = true
    }),
  }
  init.mockResolvedValueOnce(device)
  draw.mockReturnValueOnce({ set: vi.fn() })
  const renderer = await createStrands({ isConnected: true } as HTMLCanvasElement, onLost)
  expect.assert(renderer)
  renderer.render(0.25, 0.75)
  expect(frame).toHaveBeenCalledWith(device, expect.any(Function))
  if (when === 'after') renderer.dispose()
  lost.resolve()
  await lost.promise
  expect(onLost).toHaveBeenCalledTimes(when === 'before' ? 1 : 0)
  if (when === 'before') renderer.dispose()
  expect(device.dispose).toHaveBeenCalledOnce()
})
