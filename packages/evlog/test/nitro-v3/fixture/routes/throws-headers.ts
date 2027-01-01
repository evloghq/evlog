import { HTTPError, defineHandler } from 'nitro/h3'

export default defineHandler((event) => {
  event.res.errHeaders.set('Access-Control-Allow-Origin', 'https://example.com')
  throw new HTTPError({
    status: 429,
    message: 'Too many requests',
    headers: { 'Retry-After': '60' },
  })
})
