import type { H3Event } from 'h3'

/** Set by the Vercel Functions runtime; `waitUntil()` from `@vercel/functions` reads the same one. */
const VERCEL_REQUEST_CONTEXT = Symbol.for('@vercel/request-context')

type VercelRequestContext = { waitUntil?: (promise: Promise<unknown>) => void }

/**
 * Fire a PostHog custom event from the server without holding the response.
 * The capture API accepts the public project key, so this reuses the browser
 * one instead of adding a secret. A no-op when no key is configured, and
 * failures are logged and swallowed: analytics never decides a request's outcome.
 *
 * @param event The request the capture belongs to; its `waitUntil` keeps the function alive until the capture is sent
 * @param name Event name, e.g. `mcp_tool_called`
 * @param properties Event properties; sent anonymously, no person profile
 */
export function captureServerEvent(event: H3Event, name: string, properties: Record<string, unknown>): void {
  const key = useRuntimeConfig().public.posthogKey
  if (!key) return

  const delivery = $fetch('https://eu.i.posthog.com/batch/', {
    method: 'POST',
    timeout: 2000,
    body: {
      api_key: key,
      batch: [
        {
          event: name,
          distinct_id: 'evlog-docs-server',
          timestamp: new Date().toISOString(),
          properties: { ...properties, $process_person_profile: false },
        }
      ],
    },
  }).catch((error) => {
    console.error('[posthog] server capture failed', error)
  })

  // Nitro's Vercel preset leaves `event.waitUntil` unbound to the platform, so the runtime's own comes first.
  const vercel = (globalThis as { [VERCEL_REQUEST_CONTEXT]?: { get?: () => VercelRequestContext | undefined } })[VERCEL_REQUEST_CONTEXT]?.get?.()
  if (vercel?.waitUntil) vercel.waitUntil(delivery)
  else event.waitUntil(delivery)
}
