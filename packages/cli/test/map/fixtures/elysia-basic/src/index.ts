import { Elysia, t } from 'elysia'
import { evlog } from 'evlog/elysia'
import { orders } from './orders'

export const app = new Elysia()
  .use(evlog())
  .use(orders)
  .get('/health', () => ({ ok: true }))
  .post('/checkout', ({ log, body }) => {
    log.set({ cart: { id: body.cartId } })
    log.audit({ action: 'checkout.completed', actor: { type: 'user', id: 'user_1' } })
    return { ok: true }
  }, {
    body: t.Object({ cartId: t.String() }),
  })
