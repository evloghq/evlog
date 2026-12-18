import { createError, defineEventHandler, getHeader, getHeaders, getRequestHost, readRawBody, setResponseStatus } from 'h3'
import { useNitroApp } from 'nitropack/runtime'
import { ingestClientEvent } from '../../core/ingest'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Resolve platform waitUntil from Nitro event context (Cloudflare Workers, Vercel Edge). */
function resolveWaitUntil(event: unknown): ((promise: Promise<unknown>) => void) | undefined {
  if (!isRecord(event) || !isRecord(event.context)) return undefined
  const { cloudflare } = event.context
  const host = isRecord(cloudflare) && isRecord(cloudflare.context) ? cloudflare.context : event.context
  const { waitUntil } = host
  return typeof waitUntil === 'function' ? promise => waitUntil.call(host, promise) : undefined
}

/** Nitro v2 client log ingestion route. */
export default defineEventHandler(async (event) => {
  const nitroApp = useNitroApp()
  await ingestClientEvent({
    header: name => getHeader(event, name),
    headers: getHeaders(event),
    host: getRequestHost(event),
    path: event.path,
    readBody: () => readRawBody(event, 'utf8'),
    enrich: ctx => nitroApp.hooks.callHook('evlog:enrich', ctx),
    drain: ctx => nitroApp.hooks.callHook('evlog:drain', ctx),
    waitUntil: resolveWaitUntil(event),
    fail: (statusCode, message) => createError({ statusCode, message }),
  })
  setResponseStatus(event, 204)
  return null
})
