import { useLogger } from 'evlog/nitro/v3'
import { defineHandler } from 'nitro/h3'

export default defineHandler((event) => {
  const log = useLogger(event)
  log.set({ cart: { id: 'cart_1' } })
  log.audit({ action: 'checkout.completed', actor: { type: 'user', id: 'user_1' } })
  return { ok: true }
})
