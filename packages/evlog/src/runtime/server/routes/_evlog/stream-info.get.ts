import { defineHandler } from 'nitro/h3'
import { readStreamInfo } from '../../core/stream-info'

/** Nitro v3 discovery route for the local evlog stream server. */
export default defineHandler(async (event) => {
  const { headers, body } = await readStreamInfo(event.req.headers.get('origin') ?? undefined)
  for (const [name, value] of Object.entries(headers)) event.res.headers.set(name, value)
  return body
})
