import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Nitro } from 'nitro/types'
import type { NitroModuleOptions } from '../nitro'
import { prependNitroErrorHandler, serializeBundledEvlogConfig } from '../nitro'
import { prepareRedactForBridge } from '../redact'
import { registerEvlogConfigPlugin } from '../shared/configPlugin'

export type { NitroModuleOptions }

const _dir = dirname(fileURLToPath(import.meta.url))

// Nitro raw-interpolates these paths into JS string literals when generating
// the #nitro/virtual/plugins and #nitro/virtual/error-handler modules, so
// Windows backslashes would be parsed as escape sequences (\n, \v, …) and
// break module resolution. Normalize to POSIX separators.
function resolveModulePath(name: string): string {
  return resolve(_dir, name).replace(/\\/g, '/')
}

export default function evlog(options?: NitroModuleOptions) {
  return {
    name: 'evlog',
    setup(nitro: Nitro) {
      // Nitro installs modules after scanning `plugins/`: prepend so evlog's `request` hook runs before the app's.
      // No extension: Nitro's bundler resolves it.
      nitro.options.plugins = nitro.options.plugins || []
      nitro.options.plugins.unshift(resolveModulePath('plugin'))
      registerEvlogConfigPlugin(nitro, 3)

      // explicitly tell nitro to bundle evlog's files to correctly resolve nitro dependencies
      if (!nitro.options.noExternals) {
        nitro.options.noExternals = ['evlog']
      } else if (Array.isArray(nitro.options.noExternals)) {
        nitro.options.noExternals.push('evlog')
      }


      if (options?.errorHandler !== false) {
        const handlers = prependNitroErrorHandler(
          nitro.options.errorHandler,
          resolveModulePath('errorHandler'),
        )
        nitro.options.errorHandler = Array.isArray(handlers) ? handlers : [handlers]
      }

      // runtimeConfig and the JSON bridges below serialize the config:
      // RegExps would collapse to {} and function-valued redact policy
      // would vanish silently.
      prepareRedactForBridge(options?.redact)

      nitro.options.runtimeConfig ||= {}
      nitro.options.runtimeConfig.evlog = { ...nitro.options.runtimeConfig.evlog, ...options }

      // Inline only the module options. Drains need the server's runtime values.
      nitro.options.replace = nitro.options.replace || {}
      nitro.options.replace.__EVLOG_CONFIG__ = serializeBundledEvlogConfig(options)

      // Dev workers inherit the environment even when the plugin runs outside the bundle.
      process.env.__EVLOG_CONFIG = JSON.stringify(options || {})
    },
  }
}
