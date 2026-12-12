import { readFileSync } from 'node:fs'
import { createError, parseError } from 'evlog'
import { createFetch } from 'ofetch'
import { assert, describe, expect, it, onTestFinished } from 'vitest'
import { mockFetch } from '../../../packages/evlog/test/helpers/fetch'
import { checkoutFailures, checkoutPreview } from '../app/utils/errorBranches'
import { checkoutResponse } from '../app/utils/events'
import { evlogMajor, guidedContent } from './content-version'

describe.runIf(evlogMajor >= 3)('checkout error branches', () => {
  it.runIf(guidedContent)('shows the response the Errors page checkout sends before adding a code', async () => {
    const { app } = await import('../scripts/scenarios/errors/declined')
    const response = await app.request('/api/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cartId: 'cart_42' }),
    })
    const page = readFileSync(new URL('../content/3.errors/1.index.md', import.meta.url), 'utf8')
    const example = page.match(/```json \[Response.*?\]\n([\s\S]+?)\n```/)?.[1]
    assert(example, 'The checkout response needs a JSON example')
    expect(response.status).toBe(402)
    expect(JSON.parse(example)).toEqual(await response.json())
  })

  it.each(checkoutFailures)('shows the fields ofetch receives for $label', async ({ error }) => {
    const fetch = mockFetch(Response.json(createError(error), { status: error.status }))
    onTestFinished(() => fetch.mockRestore())
    const request = createFetch()
    const caught = await request<never>('/api/checkout', { method: 'POST' }).catch(parseError)
    const preview = checkoutPreview(error, false)

    expect(caught).toMatchObject(error)
    expect(preview.error).toMatchObject({ ...error, data: caught.data })
  })

  it('keeps the recovery action when all three messages are identical', () => {
    const actions = checkoutFailures.map(({ error }) => {
      const changed = checkoutPreview(error, true)
      expect(changed.error).toMatchObject({ ...error, message: 'Checkout failed' })
      expect(changed.branch).toEqual(checkoutPreview(error, false).branch)
      return [error.status, error.code, changed.branch.call, changed.branch.action]
    })
    expect(actions).toEqual([
      [402, 'PAYMENT_DECLINED', 'showRetryWithDifferentCard()', 'Use card •••• 1881'],
      [409, 'CART_EXPIRED', 'rebuildCart()', 'Review cart'],
      [409, 'OUT_OF_STOCK', 'toast.add(…)', 'Dismiss'],
    ])
  })

  it('falls back to the toast when the introductory checkout sends a 402 without a code', () => {
    const { error, branch } = checkoutPreview({ ...checkoutResponse, status: 402 }, false)
    expect(error.code).toBeUndefined()
    expect(branch.call).toBe('toast.add(…)')
  })
})
