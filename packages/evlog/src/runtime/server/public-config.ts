import { definePlugin } from 'nitro'
import { useRuntimeConfig } from 'nuxt/server'
import { createBrowserConfigFromFile } from './core/public-config'

/** Hands the browser settings of `evlog.config.ts` to the client plugin on each request. */
export default definePlugin((nitroApp) => {
  const apply = createBrowserConfigFromFile()
  if (!apply) return
  nitroApp.hooks?.hook('request', () => {
    apply(useRuntimeConfig().public?.evlog as Record<string, unknown> | undefined)
  })
})
