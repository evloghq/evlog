import { isUnactionableException } from '~/utils/exception-noise'

/**
 * Cookie-based tracking for every visitor: session replay, surveys and full
 * heatmaps run without a consent step. Session replay itself waits for the
 * project's remote config, so it starts only when enabled in the PostHog
 * project settings.
 *
 * The SDK loads once the app is idle after hydration, so it stays out of the
 * entry chunk every page downloads first.
 */
export default defineNuxtPlugin(() => {
  const key = useRuntimeConfig().public.posthogKey
  if (!key) return

  const { current } = useDocsVersions()
  onNuxtReady(async () => {
    const { default: posthog } = await import('posthog-js')
    posthog.init(key, {
      // Ingestion through the site's own origin; blockers drop the PostHog one.
      api_host: '/_ph',
      // PostHog's remote config moves events to `/i/v0/e/`, which EasyPrivacy
      // blocks on every host. `/e/` is the SDK's own default for the same events.
      rewriteRequestPath: (url) => {
        url.pathname = url.pathname.replace('/i/v0/e/', '/e/')
        return url
      },
      ui_host: 'https://eu.posthog.com',
      // Carries `capture_pageview: 'history_change'`, so posthog-js already
      // captures every SPA navigation. A router hook on top of it counts each
      // page twice.
      defaults: '2026-05-30',
      autocapture: { capture_copied_text: false, element_attribute_ignorelist: ['data-copy'] },
      mask_personal_data_properties: true,
      custom_personal_data_properties: ['email', 'q', 'query', 'search'],
      // Off in the local dev server: a Vite module error or any other dev-only
      // failure must not ship to the same error tracking project as production.
      capture_exceptions: !import.meta.dev,
      // Drop exceptions from browser extensions and browser notices with
      // nothing to debug; they only add noise to error tracking.
      before_send: (event) => {
        if (event?.event === '$exception' && isUnactionableException(event.properties)) return null
        if (event?.properties && !event.event.startsWith('$')) event.properties.docs_version = current.value?.id
        return event
      },
    })
    setPostHogClient(posthog)
  })
})
