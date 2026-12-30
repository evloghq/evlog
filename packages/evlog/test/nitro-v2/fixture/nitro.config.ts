import { resolve } from 'pathe'
import { defineNitroConfig } from 'nitropack/config'

const evlogRoot = resolve(__dirname, '../../../src')

export default defineNitroConfig({
  compatibilityDate: '2026-06-11',
  errorHandler: resolve(evlogRoot, 'nitro/errorHandler.ts'),
  plugins: [resolve(evlogRoot, 'nitro/plugin.ts')],
  // What the evlog module inlines: the fixture loads the plugin without the module.
  replace: {
    __EVLOG_CONFIG__: JSON.stringify({ silent: true }),
  },
  alias: {
    'evlog': resolve(evlogRoot, 'index.ts'),
  },
})
