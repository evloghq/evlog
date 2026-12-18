import { defineEventHandler, getHeader, setResponseHeaders } from 'h3'
import { readStreamInfo } from '../../core/stream-info'

/** Nitro v2 discovery route for the local evlog stream server. */
export default defineEventHandler(async (event) => {
  const { headers, body } = await readStreamInfo(getHeader(event, 'origin'))
  setResponseHeaders(event, headers)
  return body
})
