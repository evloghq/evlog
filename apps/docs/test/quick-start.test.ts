import { readFileSync } from 'node:fs'
import { initLogger } from 'evlog'
import { createJiti } from 'jiti'
import { assert, expect, it } from 'vitest'
import { createPipelineSpies } from '../../../packages/evlog/test/helpers/framework'
import { checkoutResponse } from '../app/utils/events'
import { guidedContent } from './content-version'

function snippet(page: string, label: string) {
  const source = readFileSync(new URL(`../content/1.start/${page}.md`, import.meta.url), 'utf8')
  const code = [...source.matchAll(/^```typescript \[([^\]]+)\].*\n([\s\S]*?)\n```$/gm)].find(([, name]) => name === label)?.[2]
  assert(code, `Missing ${label} in ${page}`)
  return code
}

it.runIf(guidedContent).each(['AWS Lambda', 'Standalone', 'Astro', 'Effect'])('%s records the declined payment with the cart', async (framework) => {
  const { drain } = createPipelineSpies()
  initLogger({ silent: true, drain })

  const route = snippet('3.quick-start', framework)
  const charge = snippet('3.quick-start', 'After log.set()')
  const checkout = route.replace(/log\.set\(.*\)/, `$&\n${charge}`)
  let run = ''
  if (framework === 'AWS Lambda') run = 'await handler({ body: requestBody })'
  if (framework === 'Astro') {
    const middleware = snippet('2.installation', 'Astro')
    run = `
      import { createRequestLogger } from 'evlog'
      const defineMiddleware = fn => fn
      ${middleware.slice(middleware.indexOf('export const onRequest'))}
      const ctx = { request, locals: {} }
      await onRequest(ctx, () => POST(ctx))`
  }
  if (framework === 'Effect') {
    run = `
      import { Layer } from 'effect'
      import { routerLayer } from 'evlog/effect'
      const { handler, dispose } = HttpRouter.toWebHandler(CheckoutRoute.pipe(Layer.provide(routerLayer())), { disableLogger: true })
      try { await handler(request) } finally { await dispose() }`
  }

  const jiti = createJiti(import.meta.url, { fsCache: false })
  const result = jiti.evalModule(`
    import { createError } from 'evlog'
    import { db, payments } from '../scripts/scenarios/services'
    const cartId = 'cart_42'
    const requestBody = JSON.stringify({ cartId })
    const request = new Request('https://example.com/api/checkout', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: requestBody,
    })
    ${checkout}
    ${run}
  `, { filename: import.meta.filename, async: true })
  if (framework === 'Effect') await result
  else await expect(result).rejects.toMatchObject({ status: 402, why: checkoutResponse.why })

  expect(drain).toHaveBeenCalledTimes(1)
  expect(drain.mock.calls[0]?.[0].event).toMatchObject({
    level: 'error',
    user: { id: 'usr_123' },
    cart: { items: 3, total: 9999 },
    error: { status: 402, ...checkoutResponse },
  })
})
