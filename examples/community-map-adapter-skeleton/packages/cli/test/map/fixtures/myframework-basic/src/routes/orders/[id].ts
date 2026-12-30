import { useLogger } from 'evlog/myframework'

export async function GET() {
  const log = useLogger()
  log.set({ order: { id: 'ord_1' } })
  return Response.json({ id: 'ord_1' })
}

export async function DELETE() {
  return new Response(null, { status: 204 })
}
