import type { H3Event, HTTPEvent } from 'nitro/h3'
import type { NitroRuntimeHooks } from 'nitro/types'
import type { H3Event as H3V1Event } from 'h3'
import type { NitroRuntimeHooks as NitroV2RuntimeHooks } from 'nitropack'
import { createAuthIdentifier, createAuthMiddleware } from '../../src/better-auth'

interface Session {
  user: { id: string, role: 'admin' | 'member' }
  session: { id: string }
}

declare const auth: { api: { getSession: (opts: { headers: Headers }) => Promise<Session | null> } }
declare function useAuth(): Promise<typeof auth>
declare const h3v2Event: H3Event
declare const httpEvent: HTTPEvent
declare const h3v1Event: H3V1Event

const identify = createAuthIdentifier(useAuth, { fields: ['id'], session: false, include: ['/api/**'] })

export const request: NitroRuntimeHooks['request'] = identify
export const requestV2: NitroV2RuntimeHooks['request'] = identify
export const fromH3v2: Promise<void> = identify(h3v2Event)
export const fromHttpEvent: Promise<void> = identify(httpEvent)
export const fromH3v1: Promise<void> = identify(h3v1Event)

createAuthIdentifier(() => auth, {
  extend: s => ({ role: s.user.role satisfies 'admin' | 'member' }),
})

createAuthMiddleware(useAuth, {
  onIdentify: (_log, s) => {
    s.user.role satisfies 'admin' | 'member'
  },
})
