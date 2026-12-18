import { definePlugin } from 'nitro'
import { useRuntimeConfig } from 'nuxt/server'
import { createBrowserConfigFromFile } from '../core/public-config'

/** Nitro v3 version of `runtime/server/public-config`. */
export default definePlugin((nitroApp) => {
  const apply = createBrowserConfigFromFile()
  if (!apply) return
  nitroApp.hooks?.hook('request', () => {
    apply(useRuntimeConfig().public?.evlog as Record<string, unknown> | undefined)
  })
})
