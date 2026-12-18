import { useNitroHooks } from 'nitro/app'
import { HTTPError, defineHandler } from 'nitro/h3'
import { ingestClientEvent } from '../../core/ingest'

/** Nitro v3 client log ingestion route. */
export default defineHandler(async (event) => {
  const hooks = useNitroHooks()
  await ingestClientEvent({
    header: name => event.req.headers.get(name) ?? undefined,
    headers: Object.fromEntries(event.req.headers.entries()),
    host: event.url.host,
    path: event.url.pathname + event.url.search,
    readBody: () => event.req.text(),
    enrich: ctx => hooks.callHook('evlog:enrich', ctx),
    drain: ctx => hooks.callHook('evlog:drain', ctx),
    waitUntil: event.req.waitUntil ? promise => event.waitUntil(promise) : undefined,
    fail: (status, message) => new HTTPError({ status, message }),
  })
  event.res.status = 204
  return null
})
