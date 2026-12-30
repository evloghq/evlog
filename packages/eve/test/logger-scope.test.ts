import { beforeEach, expect, it, vi } from 'vitest'

const emitTurn = vi.hoisted(() => vi.fn())

// Each `defineState` call gets its own store, as when eve scopes the mount's
// modules and loads the app's import of the logger without that scope.
vi.mock('eve/context', () => ({
  defineState: <T>(_name: string, initial: () => T) => {
    let value = initial()
    return {
      get: () => value,
      update: (next: (current: T) => T) => {
        value = next(value)
      },
    }
  },
}))
vi.mock('../extension/lib/emit', () => ({ emitTurn, isReplaying: () => false }))

beforeEach(() => emitTurn.mockClear())

it('puts what a tool records on the turn when eve loads the tool\'s logger outside the mount', async () => {
  const { default: hook } = await import('../extension/hooks/turns')
  vi.resetModules()
  const { useLogger } = await import('../extension/lib/logger')
  const { 'turn.started': started, 'turn.settled': settled } = hook.events as unknown as Record<string, (event: unknown, ctx: unknown) => Promise<void>>

  await started!({ data: { turnId: 'turn_0' } }, {})
  useLogger().set({ order: { id: '9001' } })
  useLogger().audit({ action: 'refund.issued', actor: { type: 'agent', id: 'refund-agent' } })
  await settled!({ data: { turnId: 'turn_0' } }, {})

  expect(emitTurn.mock.calls[0]![1].calls).toEqual([
    { op: 'set', fields: { order: { id: '9001' } } },
    { op: 'audit', input: { action: 'refund.issued', actor: { type: 'agent', id: 'refund-agent' } } },
  ])
})
