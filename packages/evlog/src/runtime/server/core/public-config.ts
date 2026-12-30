import { readEvlogFileConfig } from '../../../shared/fileConfig'

const BROWSER_KEYS = ['enabled', 'pretty', 'minLevel'] as const

/**
 * Returns a function that copies the browser settings of `evlog.config.ts` into
 * `runtimeConfig.public.evlog`, skipping the keys that `nuxt.config.ts` or a
 * `NUXT_PUBLIC_EVLOG_*` variable already set (Nitro serves a key left unset as
 * `''`). Returns `undefined` when the file sets none of them.
 */
export function createBrowserConfigFromFile(): ((browser: Record<string, unknown> | undefined) => void) | undefined {
  const file = readEvlogFileConfig()
  if (!file) return
  const fromFile = BROWSER_KEYS.filter(key => file[key] !== undefined)
  if (fromFile.length === 0) return

  return (browser) => {
    if (!browser) return
    for (const key of fromFile) {
      if (browser[key] === '' || browser[key] === undefined) browser[key] = file[key]
    }
  }
}
