import { withEvlog, useLogger, createError } from '../../../lib/evlog.ts'

export const POST = withEvlog(async (request: Request) => {
  const log = useLogger()
  const { user, cart } = await request.json()
  log.set({ user, cart })

  if (cart.coupon && user.currency !== 'usd') {
    throw createError({
      status: 422,
      message: 'Coupon rejected',
      why: `${cart.coupon} is priced in usd and the cart is in ${user.currency}`,
      fix: 'Use a coupon in the currency of the cart',
    })
  }

  return Response.json({ ok: true })
})
