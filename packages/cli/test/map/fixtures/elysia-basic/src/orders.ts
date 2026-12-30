import { Elysia } from 'elysia'
import { useLogger } from 'evlog/elysia'

export const orders = new Elysia()
  .get('/orders/:id', ({ params }) => {
    const log = useLogger()
    log.set({ order: { id: params.id } })
    return { id: params.id }
  })
  .route('DELETE', '/orders/:id', () => new Response(null, { status: 204 }))
