import { expect, it, vi } from 'vitest'
import { ref } from 'vue'

const init = vi.hoisted(() => vi.fn())
vi.mock('posthog-js', () => ({ default: { init } }))

it('defers PostHog until ready, leaves pageviews to the SDK, keeps events off the blocked path and tags product events with the active version', async () => {
  const ready = vi.fn()
  const current = ref({ id: 'v2' })
  const config = { public: { posthogKey: '' } }
  const install = vi.fn()
  vi.stubGlobal('defineNuxtPlugin', install)
  vi.stubGlobal('useRuntimeConfig', () => config)
  vi.stubGlobal('useDocsVersions', () => ({ current }))
  vi.stubGlobal('onNuxtReady', ready)
  vi.stubGlobal('setPostHogClient', vi.fn())
  await import('../app/plugins/posthog.client')
  const [setup] = install.mock.calls[0]!
  setup()
  expect(ready).not.toHaveBeenCalled()
  config.public.posthogKey = 'local-test'
  setup()
  expect(init).not.toHaveBeenCalled()
  await ready.mock.calls[0]![0]()
  expect(init).toHaveBeenCalledOnce()
  const [, options] = init.mock.calls[0]!
  expect(options.autocapture).toEqual({ capture_copied_text: false, element_attribute_ignorelist: ['data-copy'] })
  expect(options.mask_personal_data_properties).toBe(true)
  expect(options.custom_personal_data_properties).toEqual(expect.arrayContaining(['q', 'query', 'search', 'email']))
  const eventUrl = options.rewriteRequestPath(new URL('https://www.evlog.dev/_ph/i/v0/e/?compression=gzip-js'))
  expect(eventUrl.href).toBe('https://www.evlog.dev/_ph/e/?compression=gzip-js')
  const flagsUrl = options.rewriteRequestPath(new URL('https://www.evlog.dev/_ph/flags/?v=2'))
  expect(flagsUrl.href).toBe('https://www.evlog.dev/_ph/flags/?v=2')
  const pageview = { event: '$pageview', properties: { $pathname: '/start' } }
  expect(options.before_send(pageview)).toEqual({ event: '$pageview', properties: { $pathname: '/start' } })
  current.value = { id: 'v3' }
  expect(options.before_send({ event: 'prompt_used', properties: { action: 'copy' } })).toEqual({
    event: 'prompt_used', properties: { action: 'copy', docs_version: 'v3' },
  })
  vi.unstubAllGlobals()
})
