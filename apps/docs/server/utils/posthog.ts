import { $fetch } from 'ofetch'
import type { McpPostHogClient, McpPostHogMessage } from 'nitro-mcp-toolkit/posthog'

type BatchEvent = { event: string, distinct_id: string, timestamp: string, uuid?: string, properties: Record<string, unknown> }

const queue: BatchEvent[] = []

/**
 * The part of a `posthog-node` client the toolkit's `posthog()` observer uses, backed by
 * PostHog's batch endpoint and the public project key the browser already uses.
 * Events wait in memory until `flush()`, which the observer calls through `event.waitUntil`
 * at the end of each MCP request. A no-op when no key is configured; failures are logged:
 * analytics never decides a request's outcome.
 */
export const posthogClient: McpPostHogClient = {
  capture(message: McpPostHogMessage) {
    queue.push(toBatchEvent(message))
  },
  captureException(error, options) {
    const { name, message } = error instanceof Error ? error : { name: 'Error', message: String(error) }
    queue.push({
      event: '$exception',
      distinct_id: options?.distinctId ?? 'evlog-docs-server',
      timestamp: new Date().toISOString(),
      properties: {
        ...options?.properties,
        $exception_list: [{ type: name, value: message, mechanism: { handled: false, synthetic: false } }],
        ...(options?.distinctId ? {} : { $process_person_profile: false }),
      },
    })
  },
  async flush() {
    const key = useRuntimeConfig().public.posthogKey
    const batch = queue.splice(0)
    if (!key || !batch.length) return
    await $fetch('https://eu.i.posthog.com/batch/', {
      method: 'POST',
      timeout: 2000,
      body: { api_key: key, batch },
    }).catch((error) => {
      console.error('[posthog] server capture failed', error)
    })
  },
}

function toBatchEvent({ distinctId, event, properties, groups, timestamp, uuid }: McpPostHogMessage): BatchEvent {
  return {
    event,
    distinct_id: distinctId,
    timestamp: (timestamp ?? new Date()).toISOString(),
    ...(uuid ? { uuid } : {}),
    properties: groups ? { ...properties, $groups: groups } : properties,
  }
}
