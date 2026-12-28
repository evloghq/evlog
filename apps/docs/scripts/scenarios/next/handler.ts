import { withEvlog } from './lib/evlog.ts'

export const POST = withEvlog(async (request: Request) => {
  const { user, cart } = await request.json()

  return Response.json({ ok: true, user: user.id, total: cart.total })
})
