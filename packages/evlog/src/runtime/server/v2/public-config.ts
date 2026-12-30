import { defineNitroPlugin, useRuntimeConfig } from 'nitropack/runtime'
import { createBrowserConfigFromFile } from '../core/public-config'

/**
 * Hands the browser settings of `evlog.config.ts` to the client plugin. The
 * file is only evaluated by the server, so each request copies them into
 * `runtimeConfig.public.evlog`.
 */
export default defineNitroPlugin((nitroApp) => {
  const apply = createBrowserConfigFromFile()
  if (!apply) return
  nitroApp.hooks.hook('request', (event) => {
    apply(useRuntimeConfig(event).public?.evlog as Record<string, unknown> | undefined)
  })
})
