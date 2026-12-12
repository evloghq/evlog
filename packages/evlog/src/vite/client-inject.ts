import type { Plugin } from 'vite'
import type { ClientOptions } from './types'

export function createClientInjectPlugin(clientOptions: ClientOptions): Plugin {
  let isDev = true

  return {
    name: 'evlog:client-inject',

    configResolved(config) {
      isDev = config.command === 'serve'
    },

    transformIndexHtml: {
      // Vite only resolves imports in scripts present before its HTML transform.
      order: 'pre',
      handler() {
        const config: Record<string, unknown> = {}
        config.service = clientOptions.service ?? 'client'
        if (clientOptions.console !== undefined) config.console = clientOptions.console
        config.pretty = clientOptions.pretty ?? isDev
        if (clientOptions.minLevel !== undefined) config.minLevel = clientOptions.minLevel
        if (clientOptions.transport) config.transport = clientOptions.transport

        const configJson = JSON.stringify(config)

        return [
          {
            tag: 'script',
            attrs: { type: 'module' },
            children: `import{initLog}from'evlog/client'\ninitLog(${configJson})`,
            injectTo: 'head-prepend',
          },
        ]
      },
    },
  }
}
