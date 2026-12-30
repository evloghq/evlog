import { defineHandler } from 'nitro/h3'

export default defineHandler((event) => {
  const status = Number(event.url.searchParams.get('status') ?? 200)
  return new Response(JSON.stringify({ status }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
})
