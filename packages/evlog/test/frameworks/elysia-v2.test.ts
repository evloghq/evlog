import { afterAll, beforeAll, expect, vi } from 'vitest'

// Rerun the whole Elysia suite against Elysia 2. The mock swaps `elysia` for the
// test file and for `src/elysia`, so both sides of the integration see the same major.
vi.mock('elysia', () => import('elysia-v2'))

const warn = vi.spyOn(console, 'warn')

beforeAll(async () => {
  const elysia = await import('elysia')
  expect(typeof (elysia.Elysia.prototype as { resolve?: unknown }).resolve).toBe('undefined')
})

afterAll(() => {
  const deprecations = warn.mock.calls.filter(([message]) => String(message).startsWith('[Elysia]'))
  expect(deprecations).toEqual([])
  warn.mockRestore()
})

await import('./elysia.test')
