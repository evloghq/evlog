import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'

export const POST: RequestHandler = async ({ locals }) => {
  locals.log.set({ user: { id: '123' } })
  locals.log.audit({ action: 'checkout.completed', actor: { type: 'user', id: '123' } })
  return json({ ok: true })
}

export const GET: RequestHandler = () => json({ ok: true })
