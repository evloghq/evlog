import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { redactEvent, normalizeRedactConfig, resolveRedactConfig, builtinPatterns, hasFunctionRedactPolicy, FUNCTION_REDACT_POLICY_WARNING, prepareRedactForBridge, compileRedactPathMatchers, redactPathsInTree } from '../../src/redact'
import type { RedactConfig } from '../../src/types'
import { createLogger, initLogger } from '../../src/logger'
import { defined } from '../helpers/defined'
import { expectLinearTime } from '../helpers/timers'

describe('redactEvent - path-based', () => {
  it('redacts a top-level field', () => {
    const source: Record<string, unknown> = { email: 'alice@example.com', name: 'Alice' }
    const event = redactEvent(source, { paths: ['email'] })
    expect(event.email).toBe('[REDACTED]')
    expect(event.name).toBe('Alice')
    expect(source.email).toBe('alice@example.com')
  })

  it('redacts a nested field', () => {
    let event: Record<string, unknown> = {
      user: { id: '123', email: 'alice@example.com', plan: 'pro' },
    }
    event = redactEvent(event, { paths: ['user.email'] })
    const user = event.user as Record<string, unknown>
    expect(user.email).toBe('[REDACTED]')
    expect(user.id).toBe('123')
    expect(user.plan).toBe('pro')
  })

  it('redacts deeply nested fields', () => {
    let event: Record<string, unknown> = {
      payment: { card: { number: '4111111111111111', expiry: '12/26' } },
    }
    event = redactEvent(event, { paths: ['payment.card.number'] })
    const card = (event.payment as Record<string, unknown>).card as Record<string, unknown>
    expect(card.number).toBe('[REDACTED]')
    expect(card.expiry).toBe('12/26')
  })

  it('silently skips missing paths', () => {
    let event: Record<string, unknown> = { name: 'Alice' }
    event = redactEvent(event, { paths: ['user.email', 'nonexistent'] })
    expect(event.name).toBe('Alice')
    expect(event).not.toHaveProperty('user')
  })

  it('redacts multiple paths', () => {
    let event: Record<string, unknown> = {
      user: { email: 'alice@example.com', ip: '192.168.1.1' },
      token: 'secret-jwt-token',
    }
    event = redactEvent(event, { paths: ['user.email', 'user.ip', 'token'] })
    const user = event.user as Record<string, unknown>
    expect(user.email).toBe('[REDACTED]')
    expect(user.ip).toBe('[REDACTED]')
    expect(event.token).toBe('[REDACTED]')
  })

  it('uses custom replacement string', () => {
    let event: Record<string, unknown> = { user: { email: 'alice@example.com' } }
    event = redactEvent(event, { paths: ['user.email'], replacement: '***' })
    expect((event.user as Record<string, unknown>).email).toBe('***')
  })

  it('redacts non-string values at path', () => {
    let event: Record<string, unknown> = {
      user: { age: 25, settings: { notifications: true } },
    }
    event = redactEvent(event, { paths: ['user.age', 'user.settings'] })
    const user = event.user as Record<string, unknown>
    expect(user.age).toBe('[REDACTED]')
    expect(user.settings).toBe('[REDACTED]')
  })

  it('does not redact nested email when exact path is user.email only', () => {
    const event = redactEvent(
      { user: { email: 'a@b.com' }, other: { email: 'c@d.com' } },
      { paths: ['user.email'] },
    )
    expect((event.user as Record<string, unknown>).email).toBe('[REDACTED]')
    expect((event.other as Record<string, unknown>).email).toBe('c@d.com')
  })
})

describe('redactEvent - path globs', () => {
  it('redacts password at any nesting depth via shorthand', () => {
    const source: Record<string, unknown> = {
      password: 'top',
      user: { name: 'Alice', password: 'secret' },
      data: { a: { b: { password: 'deep' } } },
    }
    const event = redactEvent(source, { paths: ['password'] })
    expect(event.password).toBe('[REDACTED]')
    expect((event.user as Record<string, unknown>).password).toBe('[REDACTED]')
    expect((event.user as Record<string, unknown>).name).toBe('Alice')
    const deep = (event.data as Record<string, unknown>).a as Record<string, unknown>
    expect((deep.b as Record<string, unknown>).password).toBe('[REDACTED]')
    expect(source.user).toEqual({ name: 'Alice', password: 'secret' })
  })

  it('treats password and **.password as equivalent', () => {
    const data = {
      user: { password: 'secret' },
      password: 'top',
    }
    const shorthand = redactEvent(data, { paths: ['password'] })
    const explicit = redactEvent(data, { paths: ['**.password'] })
    expect(shorthand).toEqual(explicit)
  })

  it('replaces the entire matched value without recursing into children', () => {
    const event = redactEvent(
      { password: { nested: 'still-here' } },
      { paths: ['password'] },
    )
    expect(event.password).toBe('[REDACTED]')
  })

  it('redacts multiple shorthand segments', () => {
    const event = redactEvent(
      {
        password: 'p',
        token: 't',
        user: { apiKey: 'k', name: 'Alice' },
      },
      { paths: ['password', 'token', 'apiKey'] },
    )
    expect(event.password).toBe('[REDACTED]')
    expect(event.token).toBe('[REDACTED]')
    expect((event.user as Record<string, unknown>).apiKey).toBe('[REDACTED]')
    expect((event.user as Record<string, unknown>).name).toBe('Alice')
  })

  it('matches key-name globs without dots', () => {
    const event = redactEvent(
      {
        access_token: 'a',
        refresh_token: 'r',
        nested: { access_token: 'n' },
        username: 'alice',
      },
      { paths: ['*_token'] },
    )
    expect(event.access_token).toBe('[REDACTED]')
    expect(event.refresh_token).toBe('[REDACTED]')
    expect((event.nested as Record<string, unknown>).access_token).toBe('[REDACTED]')
    expect(event.username).toBe('alice')
  })

  it('matches path globs under a prefix', () => {
    const event = redactEvent(
      {
        user: { email: 'a@b.com', password: 'secret' },
        admin: { email: 'c@d.com' },
      },
      { paths: ['user.*'] },
    )
    expect((event.user as Record<string, unknown>).email).toBe('[REDACTED]')
    expect((event.user as Record<string, unknown>).password).toBe('[REDACTED]')
    expect((event.admin as Record<string, unknown>).email).toBe('c@d.com')
  })

  it('combines globs and exact paths', () => {
    const event = redactEvent(
      {
        password: 'everywhere',
        headers: { 'x-forwarded-for': '1.2.3.4', authorization: 'Bearer x' },
      },
      {
        paths: ['password', 'authorization', 'headers.x-forwarded-for'],
      },
    )
    expect(event.password).toBe('[REDACTED]')
    expect((event.headers as Record<string, unknown>).authorization).toBe('[REDACTED]')
    expect((event.headers as Record<string, unknown>)['x-forwarded-for']).toBe('[REDACTED]')
  })

  it('uses custom replacement string', () => {
    const event = redactEvent(
      { user: { password: 'secret' } },
      { paths: ['password'], replacement: '***' },
    )
    expect((event.user as Record<string, unknown>).password).toBe('***')
  })

  it('redacts header keys case-insensitively', () => {
    const event = redactEvent(
      {
        headers: { Authorization: 'Bearer x', Cookie: 'sid=1' },
      },
      { paths: ['authorization', 'cookie'] },
    )
    const headers = event.headers as Record<string, unknown>
    expect(headers.Authorization).toBe('[REDACTED]')
    expect(headers.Cookie).toBe('[REDACTED]')
  })

  it('redacts audit.changes nested passwords via segment shorthand', () => {
    const event = redactEvent(
      {
        audit: {
          changes: {
            before: { password: 'old' },
            after: { password: 'new' },
          },
        },
      },
      { paths: ['password'] },
    )
    const changes = (event.audit as Record<string, unknown>).changes as Record<string, unknown>
    expect((changes.before as Record<string, unknown>).password).toBe('[REDACTED]')
    expect((changes.after as Record<string, unknown>).password).toBe('[REDACTED]')
  })
})

describe('redactEvent - pattern-based', () => {
  it('redacts credit card numbers', () => {
    const ccPattern = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g
    let event: Record<string, unknown> = {
      message: 'Card 4111 1111 1111 1111 was declined',
      other: 'no card here',
    }
    event = redactEvent(event, { patterns: [ccPattern] })
    expect(event.message).toBe('Card [REDACTED] was declined')
    expect(event.other).toBe('no card here')
  })

  it('redacts email addresses', () => {
    const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g
    let event: Record<string, unknown> = {
      user: { note: 'Contact alice@example.com for details' },
    }
    event = redactEvent(event, { patterns: [emailPattern] })
    expect((event.user as Record<string, unknown>).note).toBe('Contact [REDACTED] for details')
  })

  it('redacts IP addresses', () => {
    const ipPattern = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g
    let event: Record<string, unknown> = {
      client: { ip: '192.168.1.1' },
      log: 'Connection from 10.0.0.5 established',
    }
    event = redactEvent(event, { patterns: [ipPattern] })
    expect((event.client as Record<string, unknown>).ip).toBe('[REDACTED]')
    expect(event.log).toBe('Connection from [REDACTED] established')
  })

  it('applies multiple patterns', () => {
    const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g
    const ipPattern = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g
    let event: Record<string, unknown> = {
      message: 'User alice@example.com connected from 10.0.0.1',
    }
    event = redactEvent(event, { patterns: [emailPattern, ipPattern] })
    expect(event.message).toBe('User [REDACTED] connected from [REDACTED]')
  })

  it('handles arrays with string values', () => {
    const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g
    let event: Record<string, unknown> = {
      recipients: ['alice@example.com', 'bob@example.com', 'not-an-email'],
    }
    event = redactEvent(event, { patterns: [emailPattern] })
    const recipients = event.recipients as string[]
    expect(recipients[0]).toBe('[REDACTED]')
    expect(recipients[1]).toBe('[REDACTED]')
    expect(recipients[2]).toBe('not-an-email')
  })

  it('handles arrays with nested objects', () => {
    const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g
    let event: Record<string, unknown> = {
      users: [
        { name: 'Alice', email: 'alice@test.com' },
        { name: 'Bob', email: 'bob@test.com' },
      ],
    }
    event = redactEvent(event, { patterns: [emailPattern] })
    const users = event.users as Record<string, unknown>[]
    expect(defined(users[0], 'users[0]').email).toBe('[REDACTED]')
    expect(defined(users[1], 'users[1]').email).toBe('[REDACTED]')
    expect(defined(users[0], 'users[0]').name).toBe('Alice')
  })

  it('uses custom replacement string', () => {
    let event: Record<string, unknown> = {
      message: 'User alice@example.com logged in',
    }
    event = redactEvent(event, {
      patterns: [/[\w.+-]+@[\w-]+\.[\w.]+/g],
      replacement: '***',
    })
    expect(event.message).toBe('User *** logged in')
  })

  it('skips non-string non-object values', () => {
    let event: Record<string, unknown> = {
      count: 42,
      active: true,
      name: null,
    }
    event = redactEvent(event, { patterns: [/test/g] })
    expect(event.count).toBe(42)
    expect(event.active).toBe(true)
    expect(event.name).toBeNull()
  })
})

describe('redactEvent - combined paths + patterns', () => {
  it('applies both path and pattern redaction', () => {
    let event: Record<string, unknown> = {
      user: {
        email: 'alice@example.com',
        ip: '192.168.1.1',
      },
      message: 'Payment with card 4111-1111-1111-1111 processed',
    }
    event = redactEvent(event, {
      paths: ['user.email', 'user.ip'],
      patterns: [/\b\d{4}[-]?\d{4}[-]?\d{4}[-]?\d{4}\b/g],
    })
    const user = event.user as Record<string, unknown>
    expect(user.email).toBe('[REDACTED]')
    expect(user.ip).toBe('[REDACTED]')
    expect(event.message).toBe('Payment with card [REDACTED] processed')
  })
})

describe('redactEvent - edge cases', () => {
  it('does not mutate nested references in the input', () => {
    const nested = { ip: '192.168.1.1' }
    const array = ['192.168.1.2']
    const source: Record<string, unknown> = { nested, items: array }
    const redacted = redactEvent(source, defined(resolveRedactConfig({ builtins: ['ipv4'] }), 'redact config'))

    expect(nested.ip).toBe('192.168.1.1')
    expect(array).toEqual(['192.168.1.2'])
    expect((redacted.nested as Record<string, unknown>).ip).toBe('***.***.***.1')
    expect(redacted.items).toEqual(['***.***.***.2'])
  })

  it('redacts events that contain non-cloneable values', () => {
    const source: Record<string, unknown> = {
      email: 'alice@example.com',
      handler: () => {},
    }
    const redacted = redactEvent(source, { patterns: [/[\w.+-]+@[\w-]+\.[\w.]+/g] })
    expect(typeof source.handler).toBe('function')
    expect(redacted.email).toBe('[REDACTED]')
    expect(redacted).not.toHaveProperty('handler')
  })

  it('leaves prototype accessors of native objects alone during path redaction', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cause = new DOMException('Upstream request timed out', 'TimeoutError')
    const redacted = redactEvent(
      {
        error: {
          code: 'UPSTREAM_TIMEOUT',
          cause,
        },
      },
      { paths: ['*code'] },
    )

    expect(redacted).toMatchObject({
      error: {
        code: '[REDACTED]',
        cause: expect.any(DOMException),
      },
    })
    expect(cause.name).toBe('TimeoutError')
    // `DOMException.code` matches `*code`, but it lives on the prototype: the walk
    // never sees it, so there is nothing to fail to write.
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('leaves prototype accessors of native objects alone during pattern redaction', () => {
    const cause = new DOMException('Contact alice@example.com', 'NetworkError')
    const redacted = redactEvent(
      {
        message: 'Contact alice@example.com',
        error: { cause },
      },
      { patterns: [/[\w.+-]+@[\w-]+\.[\w.]+/g] },
    )

    expect(redacted.message).toBe('Contact [REDACTED]')
    expect(redacted).toMatchObject({
      error: {
        cause: expect.objectContaining({
          message: 'Contact alice@example.com',
        }),
      },
    })
  })

  it('leaves prototype accessors of native objects alone during built-in masking', () => {
    const cause = new DOMException('Contact alice@example.com', 'NetworkError')
    const config = defined(resolveRedactConfig({ builtins: ['email'] }), 'redact config')
    const redacted = redactEvent(
      {
        message: 'Contact alice@example.com',
        error: { cause },
      },
      config,
    )

    expect(redacted.message).toBe('Contact a***@***.com')
    expect(redacted).toMatchObject({
      error: {
        cause: expect.objectContaining({
          message: 'Contact alice@example.com',
        }),
      },
    })
  })

  // Skipping every non-plain object would also skip these — a class instance
  // reaching the walker un-cloned still carries its own fields in the open.
  it('redacts own fields of a class instance', () => {
    class Session {
      constructor(public readonly userId: string, public token: string) {}
    }

    const tree: Record<string, unknown> = { session: new Session('u_1', 'sk_live_secret') }
    redactPathsInTree(tree, defined(compileRedactPathMatchers(['token']), 'matchers'), '[REDACTED]')

    expect((tree.session as Session).token).toBe('[REDACTED]')
    expect((tree.session as Session).userId).toBe('u_1')
  })

  it('warns instead of throwing when a matched field cannot be rewritten', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const frozen = Object.defineProperty({}, 'token', {
      value: 'sk_live_secret',
      enumerable: true,
      writable: false,
      configurable: false,
    })

    expect(() => {
      redactPathsInTree({ frozen }, defined(compileRedactPathMatchers(['token']), 'matchers'), '[REDACTED]')
    }).not.toThrow()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('frozen.token'))
  })

  it('handles empty config gracefully', () => {
    let event: Record<string, unknown> = { user: { email: 'alice@example.com' } }
    event = redactEvent(event, {})
    expect((event.user as Record<string, unknown>).email).toBe('alice@example.com')
  })

  it('handles empty paths array', () => {
    let event: Record<string, unknown> = { secret: 'value' }
    event = redactEvent(event, { paths: [] })
    expect(event.secret).toBe('value')
  })

  it('handles empty patterns array', () => {
    let event: Record<string, unknown> = { secret: 'value' }
    event = redactEvent(event, { patterns: [] })
    expect(event.secret).toBe('value')
  })

  it('handles null/undefined values in the tree', () => {
    let event: Record<string, unknown> = {
      user: null,
      data: undefined,
      valid: 'test@example.com',
    }
    event = redactEvent(event, {
      paths: ['user.email'],
      patterns: [/[\w.+-]+@[\w-]+\.[\w.]+/g],
    })
    expect(event.user).toBeNull()
    expect(event.data).toBeUndefined()
    expect(event.valid).toBe('[REDACTED]')
  })
})

describe('redactEvent - built-in pre-checks', () => {
  // The shortest string each pattern matches, so every length check sits on its boundary.
  const shortest: Array<[keyof typeof builtinPatterns, string, string]> = [
    ['creditCard', '4111111111111111', '****1111'],
    ['email', 'a@b.co', 'a***@***.co'],
    ['ipv4', '1.2.3.4', '***.***.***.4'],
    ['phone', '+123456', '+123******56'],
    ['jwt', 'eyJ.a.b', 'eyJ***.***'],
    ['bearer', 'Bearer abcdefgh', 'Bearer ***'],
    ['iban', 'DE89370400440532', 'DE89****532'],
    ['apiKeys', 'xoxb-abcdefghij', 'xoxb-***'],
    ['privateKey', '-----BEGIN PRIVATE KEY-----', '-----BEGIN PRIVATE KEY-----***'],
    ['urlPassword', 'a://:b@', 'a://:***@'],
  ]

  it.each(shortest)('%s masks its shortest match and keeps one character less', (name, value, masked) => {
    expect(value).toMatch(new RegExp(builtinPatterns[name].pattern.source, builtinPatterns[name].pattern.flags))
    const config = defined(resolveRedactConfig({ builtins: [name] }), 'redact config')
    expect(redactEvent({ value, short: value.slice(0, -1) }, config)).toEqual({ value: masked, short: value.slice(0, -1) })
  })

  it('masks a JWT and a Bearer token that carry no digit and no @', () => {
    const config = defined(resolveRedactConfig(true), 'redact config')
    expect(redactEvent({ jwt: 'eyJabc.def.ghi', auth: 'bearer abcdefghij' }, config)).toEqual({ jwt: 'eyJ***.***', auth: 'Bearer ***' })
  })

  it('masks a token and a private key block that carry no digit and no @', () => {
    const config = defined(resolveRedactConfig({ builtins: ['apiKeys', 'privateKey'] }), 'redact config')
    const token = ['ghp', 'a'.repeat(36)].join('_')
    expect(redactEvent({ token, key: '-----BEGIN PRIVATE KEY-----\nabc' }, config)).toEqual({ token: 'ghp_***', key: '-----BEGIN PRIVATE KEY-----***' })
  })

  it('gives the same result as running every pattern on every string', () => {
    const maskers = Object.values(builtinPatterns)
    const reference = (value: string) => maskers.reduce((acc, { pattern, mask }) => acc.replace(new RegExp(pattern.source, pattern.flags), mask), value)
    const config = defined(resolveRedactConfig({ builtins: Object.keys(builtinPatterns) as Array<keyof typeof builtinPatterns> }), 'redact config')
    const alphabet = '0123456789abcdeyJBrRE@.-+()/= \t'
    const pieces = ['eyJ', 'Bearer ', 'bearer\t', '4111 1111 1111 1111', '4111-1111', '@example.com', 'jane.doe+x@mail.example.co', 'FR76', '192.168.', 'node_modules/.pnpm/a@1.2.3_@b+c@4.5.6_d/', ':1204:17)', 'ghp_', 'gho_', 'github_pat_', 'npm_', 'sk-ant-', 'sk-proj-', 'sk_live_', 'rk_live_', 'xoxb-', 'xoxp-', 'xapp-', 'AKIA', 'ASIA', ['ghp', 'a'.repeat(36)].join('_'), '-----BEGIN PRIVATE KEY-----', '-----END PRIVATE KEY-----', 'postgres://a:', 'a://:']
    let seed = 1
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let i = 0; i < 5000; i++) {
      let value = ''
      for (let n = Math.floor(random() * 80); n > 0; n--) {
        value += random() < 0.1 ? pieces[Math.floor(random() * pieces.length)] : alphabet[Math.floor(random() * alphabet.length)]
      }
      expect(redactEvent({ value }, config).value).toBe(reference(value))
    }
  })
})

describe('redactEvent - copy', () => {
  const config = defined(resolveRedactConfig(true), 'redact config')

  it('returns a copy at every level', () => {
    const event = { user: { email: 'alice@example.com', plan: 'pro' }, items: [{ id: 'a' }] }
    const redacted = redactEvent(event, config)
    expect(redacted).toEqual({ user: { email: 'a***@***.com', plan: 'pro' }, items: [{ id: 'a' }] })
    expect(redacted.user).not.toBe(event.user)
    expect(redacted.items).not.toBe(event.items)
    expect((redacted.items as unknown[])[0]).not.toBe(event.items[0])
    expect(event.user.email).toBe('alice@example.com')
  })

  it('keeps a Date and an array hole, and still redacts the fields around them', () => {
    const redacted = redactEvent({ at: new Date(0), email: 'alice@example.com', password: 'x', items: [, 'a@b.co'] }, config)
    expect(redacted.at).toBeInstanceOf(Date)
    expect(redacted.email).toBe('a***@***.com')
    expect(redacted.password).toBe('[REDACTED]')
    expect(0 in (redacted.items as unknown[])).toBe(false)
    expect((redacted.items as unknown[])[1]).toBe('a***@***.co')
  })

  it('stores a __proto__ key as a field', () => {
    const redacted = redactEvent(JSON.parse('{"__proto__":{"email":"alice@example.com"}}'), config)
    expect(Object.getPrototypeOf(redacted)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(redacted, '__proto__')?.value).toEqual({ email: 'a***@***.com' })
  })

  it('passes array indexes in the path of a replaced secret', () => {
    const paths: string[] = []
    const replacement = (_value: unknown, ctx: { path: string }) => {
      paths.push(ctx.path)
      return '[x]'
    }
    expect(redactEvent({ items: [{ apiToken: 'x' }] }, defined(resolveRedactConfig({ replacement }), 'redact config'))).toEqual({ items: [{ apiToken: '[x]' }] })
    expect(paths).toEqual(['items.0.apiToken'])
  })
})

describe('redactEvent - secrets built-in', () => {
  const redact = (event: Record<string, unknown>, input: Parameters<typeof resolveRedactConfig>[0] = true) =>
    redactEvent(event, defined(resolveRedactConfig(input), 'redact config'))

  it('replaces keys ending in password, passwd, secret or token at any depth', () => {
    const result = redact({
      password: 'hunter2',
      user: { newPassword: 'n3w', db_passwd: 'pw' },
      oauth: { client_secret: 'cs_1', accessToken: 'at_1', refresh_token: 'rt_1' },
      env: { API_TOKEN: 'tok', SECRET: 's' },
      sessions: [{ token: 'abc' }],
    })
    expect(result).toEqual({
      password: '[REDACTED]',
      user: { newPassword: '[REDACTED]', db_passwd: '[REDACTED]' },
      oauth: { client_secret: '[REDACTED]', accessToken: '[REDACTED]', refresh_token: '[REDACTED]' },
      env: { API_TOKEN: '[REDACTED]', SECRET: '[REDACTED]' },
      sessions: [{ token: '[REDACTED]' }],
    })
  })

  it('replaces keys ending in apiKey, privateKey, credentials, authorization, dsn or connectionString', () => {
    const result = redact({
      apiKey: 'k1',
      api_key: 'k2',
      privateKey: 'p1',
      private_key: 'p2',
      credentials: { user: 'u' },
      authorization: 'Basic abc',
      dsn: 'https://key@example.com/1',
      connectionString: 'postgres://u:p@h',
      connection_string: 'postgres://u:p@h',
    })
    expect(result).toEqual({
      apiKey: '[REDACTED]',
      api_key: '[REDACTED]',
      privateKey: '[REDACTED]',
      private_key: '[REDACTED]',
      credentials: '[REDACTED]',
      authorization: '[REDACTED]',
      dsn: '[REDACTED]',
      connectionString: '[REDACTED]',
      connection_string: '[REDACTED]',
    })
  })

  it('keeps cache and idempotency keys, which only end in key', () => {
    const event = { cacheKey: 'user:42', idempotencyKey: 'ord_123', key: 'short', monkey: 'banana' }
    expect(redact(event)).toEqual(event)
  })

  it('keeps token counters and keys that only start with a secret word', () => {
    const event = {
      gen_ai: {
        usage: { total_tokens: 1200, input_tokens: 800, cache_read: { input_tokens: 600 } },
        response: { tokens_per_second: 42 },
      },
      auth: { tokenType: 'Bearer', passwordChangedAt: '2026-01-01' },
    }
    expect(redact(event)).toEqual(event)
  })

  it('keeps booleans and null, and replaces numbers and objects whole', () => {
    const result = redact({ hasPassword: true, secret: null, pinPassword: 1234, token: { value: 'abc', expiresIn: 60 } })
    expect(result).toEqual({ hasPassword: true, secret: null, pinPassword: '[REDACTED]', token: '[REDACTED]' })
  })

  it('uses the configured replacement', () => {
    expect(redact({ password: 'hunter2' }, { replacement: '***' })).toEqual({ password: '***' })
  })

  it('is on by default and off when not listed in builtins', () => {
    expect(redact({ password: 'x' }, {}).password).toBe('[REDACTED]')
    expect(redact({ password: 'x' }, { builtins: ['email'] }).password).toBe('x')
    expect(redact({ password: 'x' }, { builtins: ['secrets'] }).password).toBe('[REDACTED]')
    expect(redact({ password: 'x' }, { builtins: false }).password).toBe('x')
  })

  it('survives the JSON config bridge', () => {
    const config = defined(normalizeRedactConfig({ builtins: ['secrets'] }), 'redact config')
    expect(config._maskers).toHaveLength(0)
    expect(redactEvent({ password: 'x', email: 'a@b.com' }, config)).toEqual({ password: '[REDACTED]', email: 'a@b.com' })
  })

  it('replaces secret query parameters in URL strings', () => {
    const result = redact({
      url: 'https://app.example.com/callback?access_token=oauth-access&password=hunter2&token=plain-token&keep=ok',
      request: { url: '/callback?client_secret=cs_1&page=2' },
      redirects: ['/login?next=/home&refreshToken=rt_1'],
    })
    expect(result).toEqual({
      url: 'https://app.example.com/callback?access_token=[REDACTED]&password=[REDACTED]&token=[REDACTED]&keep=ok',
      request: { url: '/callback?client_secret=[REDACTED]&page=2' },
      redirects: ['/login?next=/home&refreshToken=[REDACTED]'],
    })
  })

  it('replaces secret parameters in URL fragments', () => {
    const result = redact({
      url: 'https://app.example.com/callback#access_token=frag-token&state=xyz&token_type=bearer',
      route: 'https://app.example.com/#/callback?token=route-token',
      request: { url: 'https://app.example.com/cb?code=c1&password=hunter2#access_token=frag-token' },
    })
    expect(result).toEqual({
      url: 'https://app.example.com/callback#access_token=[REDACTED]&state=xyz&token_type=bearer',
      route: 'https://app.example.com/#/callback?token=[REDACTED]',
      request: { url: 'https://app.example.com/cb?code=c1&password=[REDACTED]#access_token=[REDACTED]' },
    })
  })

  it('keeps anchors, hash routes and empty parameters', () => {
    const event = {
      links: ['https://docs.example.com/guide#password-reset', 'https://app.example.com/#/settings/token', '/cb?token=&next=/home'],
      form: 'grant_type=refresh&client_secret=cs_1',
    }
    expect(redact(event)).toEqual(event)
  })

  it('still masks value-shaped data in the rest of the URL', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.e30.sig'
    expect(redact({ url: `https://app.example.com/cb?token=plain&email=alice@example.com&id=${jwt}` }).url)
      .toBe('https://app.example.com/cb?token=[REDACTED]&email=a***@***.com&id=eyJ***.***')
  })

  it('leaves the query and fragment to secrets when urlPassword masks the userinfo', () => {
    const url = 'https://user:pw@app.example.com/cb?code=c1#state=s1'
    expect(redact({ url }, { builtins: ['urlPassword'] }).url).toBe('https://user:***@app.example.com/cb?code=c1#state=s1')
    expect(redact({ url: 'https://user:pw@app.example.com/cb?token=t1' }, { builtins: ['urlPassword', 'secrets'] }).url)
      .toBe('https://user:***@app.example.com/cb?token=[REDACTED]')
  })

  it('leaves the userinfo of a URL to urlPassword, even when the password holds a query-like part', () => {
    const both = { builtins: ['secrets', 'urlPassword'] } as const
    expect(redact({ url: 'postgres://user:pa?token=abc@host/db' }, { builtins: [...both.builtins] }).url).toBe('postgres://user:***@host/db')
    expect(redact({ url: 'postgres://user:pa#token=abc@host/db?sslmode=require&password=pw' }, { builtins: [...both.builtins] }).url)
      .toBe('postgres://user:***@host/db?sslmode=require&password=[REDACTED]')
    expect(redact({ url: 'postgres://user:pa?token=abc@host/db' }, { builtins: ['secrets'] }).url).toBe('postgres://user:pa?token=abc@host/db')
  })

  it('keeps scanning a query whose parameters hold a URL with userinfo', () => {
    expect(redact({ url: '/cb?next=https://u:p@host/path&token=opaque' }, { builtins: ['secrets'] }).url)
      .toBe('/cb?next=https://u:p@host/path&token=[REDACTED]')
    expect(redact({ url: '/cb?token=https://u:p@host/path' }, { builtins: ['secrets'] }).url).toBe('/cb?token=[REDACTED]')
    expect(redact({ url: '/cb?next=https://u:p@host/path&token=opaque' }, { builtins: ['secrets', 'urlPassword'] }).url)
      .toBe('/cb?next=https://u:***@host/path&token=[REDACTED]')
    expect(redact({ note: 'see /cb?token=t1 then postgres://user:pa?token=abc@host/db?password=pw' }, { builtins: ['secrets', 'urlPassword'] }).note)
      .toBe('see /cb?token=[REDACTED] then postgres://user:***@host/db?password=[REDACTED]')
  })

  it('finds the query past every userinfo of several URLs in one string', () => {
    const cases: Array<[input: string, expected: string]> = [
      ['postgres://u:pa?token=abc@host/db postgres://v:pb@host?password=pw', 'postgres://u:pa?token=abc@host/db postgres://v:pb@host?password=[REDACTED]'],
      ['postgres://u:pa#x@h postgres://v:pb?y@h#password=pw&state=s', 'postgres://u:pa#x@h postgres://v:pb?y@h#password=[REDACTED]&state=s'],
      ['/a?token=t1 then postgres://u:pa?token=abc@h', '/a?token=[REDACTED] then postgres://u:pa?token=abc@h'],
      ['a://:a@a://:a@a://:a@?token=x', 'a://:a@a://:a@a://:a@?token=[REDACTED]'],
    ]
    for (const [input, expected] of cases) {
      expect(redact({ input }, { builtins: ['secrets'] }).input).toBe(expected)
    }
  })

  it('finds the query in linear time after many userinfos', () => {
    const config = defined(resolveRedactConfig(true), 'redact config')
    const input = (n: number) => `${'a://:a@'.repeat(18_750 * n)}?`
    expectLinearTime(value => redactEvent({ message: value }, config), input, input(1).slice(0, 16))
  })

  it('reads percent-encoded parameter names and keeps them as written', () => {
    const result = redact({
      url: '/cb?access_tok%65n=opaque&keep=ok',
      fragment: 'https://app.example.com/cb#%70assword=pw&state=s1',
      malformed: '/cb?a%zz=1&token%=2&tok%65n=3',
    })
    expect(result).toEqual({
      url: '/cb?access_tok%65n=[REDACTED]&keep=ok',
      fragment: 'https://app.example.com/cb#%70assword=[REDACTED]&state=s1',
      malformed: '/cb?a%zz=1&token%=2&tok%65n=[REDACTED]',
    })
  })

  it('keeps replacing parsed query parameters by key', () => {
    const result = redact({ request: { query: { access_token: 'a', password: 'p', token: 't', keep: 'ok' } } })
    expect(result).toEqual({ request: { query: { access_token: '[REDACTED]', password: '[REDACTED]', token: '[REDACTED]', keep: 'ok' } } })
  })

  it('leaves URL parameters alone when secrets is not listed', () => {
    expect(redact({ url: '/cb?token=abc' }, { builtins: ['email'] }).url).toBe('/cb?token=abc')
  })

  it('passes the parameter value and the field path to a function replacement', () => {
    const replacement = vi.fn((matched: unknown) => `[len:${String(matched).length}]`)
    expect(redact({ request: { url: '/cb?token=abcdef' } }, { replacement })).toEqual({ request: { url: '/cb?token=[len:6]' } })
    expect(replacement).toHaveBeenCalledWith('abcdef', { path: 'request.url', key: 'url' })
  })
})

/** The built-ins `redact: true` runs, in their run order. */
const DEFAULT_PATTERNS = ['bearer', 'apiKeys', 'privateKey', 'urlPassword', 'iban', 'creditCard', 'email', 'ipv4', 'phone', 'jwt'] as const

function maskerSources(config: RedactConfig): string[] {
  return defined(config._maskers, 'maskers').map(([pattern]) => pattern.source)
}

function patternSources(names: ReadonlyArray<keyof typeof builtinPatterns>): string[] {
  return names.map(name => builtinPatterns[name].pattern.source)
}

describe('resolveRedactConfig', () => {
  it('returns undefined for false', () => {
    expect(resolveRedactConfig(false)).toBeUndefined()
  })

  it('returns undefined for undefined', () => {
    expect(resolveRedactConfig(undefined)).toBeUndefined()
  })

  it('returns the default built-in maskers for true', () => {
    const config = defined(resolveRedactConfig(true), 'redact config')
    expect(maskerSources(config)).toEqual(patternSources(DEFAULT_PATTERNS))
  })

  it('includes the default built-in maskers when object is passed', () => {
    const config = defined(resolveRedactConfig({ paths: ['user.password'] }), 'redact config')
    expect(config.paths).toEqual(['user.password'])
    expect(maskerSources(config)).toEqual(patternSources(DEFAULT_PATTERNS))
  })

  it('runs a credential built-in only when listed, in built-in order whatever the list order', () => {
    const config = defined(resolveRedactConfig({ builtins: ['email', 'urlPassword', 'apiKeys'] }), 'redact config')
    expect(maskerSources(config)).toEqual(patternSources(['apiKeys', 'urlPassword', 'email']))
  })

  it('disables built-ins with builtins: false', () => {
    const config = defined(resolveRedactConfig({ builtins: false, paths: ['user.email'] }), 'redact config')
    expect(config.paths).toEqual(['user.email'])
    expect(config._maskers).toBeUndefined()
    expect(config.patterns).toBeUndefined()
  })

  it('selects specific built-in maskers', () => {
    const config = defined(resolveRedactConfig({ builtins: ['email', 'creditCard'] }), 'redact config')
    expect(config._maskers).toHaveLength(2)
  })

  it('keeps custom patterns separate from built-in maskers', () => {
    const custom = /SECRET_\w+/g
    const config = defined(resolveRedactConfig({
      builtins: ['email'],
      patterns: [custom],
    }), 'redact config')
    expect(config._maskers).toHaveLength(1)
    expect(config.patterns).toHaveLength(1)
  })

  it('precompiles path matchers', () => {
    const config = defined(resolveRedactConfig({ paths: ['user.password', '*_token'] }), 'redact config')
    expect(config._pathMatchers).toBeDefined()

    const redacted = redactEvent({ user: { password: 'hunter2' }, api_token: 'abc' }, config)
    expect((redacted.user as Record<string, unknown>).password).toBe('[REDACTED]')
    expect(redacted.api_token).toBe('[REDACTED]')
  })

  it('redacts identically with and without precompiled matchers', () => {
    const event = { user: { Password: 'hunter2', name: 'jo' }, nested: { secret_token: 'x' } }
    const paths = ['password', '*_token']
    const resolved = defined(resolveRedactConfig({ builtins: false, paths }), 'redact config')
    const adHoc: RedactConfig = { builtins: false, paths }
    expect(redactEvent(event, resolved)).toEqual(redactEvent(event, adHoc))
  })
})

describe('normalizeRedactConfig', () => {
  it('returns undefined for undefined input', () => {
    expect(normalizeRedactConfig(undefined)).toBeUndefined()
  })

  it('returns undefined for false', () => {
    expect(normalizeRedactConfig(false)).toBeUndefined()
  })

  it('resolves true to the default built-in maskers', () => {
    const config = defined(normalizeRedactConfig(true), 'redact config')
    expect(maskerSources(config)).toEqual(patternSources(DEFAULT_PATTERNS))
  })

  it('keeps a credential built-in listed in a config that crossed the JSON bridge', () => {
    const config = defined(normalizeRedactConfig(JSON.parse(JSON.stringify({ builtins: ['urlPassword'] }))), 'redact config')
    expect(redactEvent({ url: 'postgres://app:hunter2@db:5432/app' }, config)).toEqual({ url: 'postgres://app:***@db:5432/app' })
  })

  it('preserves paths and replacement', () => {
    const config = normalizeRedactConfig({
      paths: ['user.email'],
      replacement: '***',
    })
    expect(config?.paths).toEqual(['user.email'])
    expect(config?.replacement).toBe('***')
  })

  it('converts string patterns to RegExp separately from built-in maskers', () => {
    const config = defined(normalizeRedactConfig({
      patterns: ['\\b\\d{4}\\b'],
    }), 'redact config')
    expect(maskerSources(config)).toEqual(patternSources(DEFAULT_PATTERNS))
    expect(config.patterns).toHaveLength(1)
    expect(defined(config.patterns?.[0], 'patterns[0]').source).toBe('\\b\\d{4}\\b')
  })

  it('converts source/flags objects to RegExp', () => {
    const config = defined(normalizeRedactConfig({
      builtins: false,
      patterns: [{ source: '\\d+', flags: 'gi' }],
    }), 'redact config')
    const pattern = defined(config.patterns?.[0], 'patterns[0]')
    expect(pattern).toBeInstanceOf(RegExp)
    expect(pattern.source).toBe('\\d+')
    expect(pattern.flags).toBe('gi')
  })

  it('preserves existing RegExp instances', () => {
    const re = /test/g
    const config = defined(normalizeRedactConfig({
      builtins: false,
      patterns: [re],
    }), 'redact config')
    const pattern = defined(config.patterns?.[0], 'patterns[0]')
    expect(pattern.source).toBe(re.source)
    expect(pattern.flags).toBe(re.flags)
  })

  it('filters out invalid pattern entries', () => {
    const config = normalizeRedactConfig({
      builtins: false,
      patterns: ['valid', 42, null, undefined],
    })
    expect(config?.patterns).toHaveLength(1)
  })

  it('ignores invalid regex sources without throwing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const config = normalizeRedactConfig({
      builtins: false,
      patterns: ['valid', '(unclosed', { source: '[', flags: 'g' }],
    })
    expect(config?.patterns).toHaveLength(1)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('warns on pattern objects without a source field instead of dropping them silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const config = normalizeRedactConfig({
      builtins: false,
      patterns: [{ source: '\\d+' }, {}],
    })
    expect(config?.patterns).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith('[normalizeRedactConfig] Ignoring redact pattern object without a `source` field')
    warn.mockRestore()
  })

  it('handles builtins field from deserialized JSON', () => {
    const config = normalizeRedactConfig({
      builtins: ['email', 'creditCard'],
      paths: ['user.ssn'],
    })
    expect(config?._maskers).toHaveLength(2)
    expect(config?.paths).toEqual(['user.ssn'])
  })
})

describe('redactEvent - function replacement', () => {
  it('derives the replacement from a path-matched value', () => {
    const event = redactEvent(
      { user: { email: 'alice@example.com' } },
      { builtins: false, paths: ['user.email'], replacement: matched => `len:${String(matched).length}` },
    )
    expect((event.user as Record<string, unknown>).email).toBe('len:17')
  })

  it('passes the dot path and leaf key for path matches', () => {
    const seen: Array<{ path: string, key: string }> = []
    redactEvent(
      { user: { email: 'a@b.co' }, items: [{ token: 'x' }] },
      {
        builtins: false,
        paths: ['user.email', 'token'],
        replacement: (_matched, ctx) => {
          seen.push({ path: ctx.path, key: ctx.key })
          return '[x]'
        },
      },
    )
    expect(seen).toEqual([
      { path: 'user.email', key: 'email' },
      { path: 'items.0.token', key: 'token' },
    ])
  })

  it('receives the whole subtree when a path matches an object', () => {
    let matched: unknown
    redactEvent(
      { payment: { card: { number: '4111', expiry: '12/26' } } },
      {
        builtins: false,
        paths: ['payment.card'],
        replacement: (value) => {
          matched = value
          return '[card]'
        },
      },
    )
    expect(matched).toEqual({ number: '4111', expiry: '12/26' })
  })

  it('derives the replacement from a pattern match, with capture groups', () => {
    const event = redactEvent(
      { path: '/public/claim/eyJhbGciOiJIUzI1NiJ9' },
      {
        builtins: false,
        patterns: [/\/public\/claim\/([A-Za-z0-9._-]{12,})/g],
        replacement: (_match, ctx) => `/public/claim/[tok:${defined(ctx.groups?.[0], 'group').slice(0, 6)}]`,
      },
    )
    expect(event.path).toBe('/public/claim/[tok:eyJhbG]')
  })

  it('exposes capture groups alongside named groups', () => {
    let groups: Array<string | undefined> | undefined
    redactEvent(
      { path: '/u/42' },
      {
        builtins: false,
        patterns: [/\/u\/(?<id>\d+)/g],
        replacement: (_match, ctx) => {
          ({ groups } = ctx)
          return '/u/[id]'
        },
      },
    )
    expect(groups).toEqual(['42'])
  })

  it('passes the path of the string field a pattern matched', () => {
    let path: string | undefined
    redactEvent(
      { request: { headers: { authorization: 'token abcdef' } } },
      {
        builtins: false,
        patterns: [/abcdef/g],
        replacement: (_match, ctx) => {
          ({ path } = ctx)
          return '[x]'
        },
      },
    )
    expect(path).toBe('request.headers.authorization')
  })

  it('falls back to [REDACTED] when the replacement throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = redactEvent(
      { token: 'secret-value' },
      {
        builtins: false,
        paths: ['token'],
        replacement: () => {
          throw new Error('bad policy')
        },
      },
    )
    expect(event.token).toBe('[REDACTED]')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('falls back to [REDACTED] when the replacement returns a non-string', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = redactEvent(
      { token: 'secret-value' },
      { builtins: false, paths: ['token'], replacement: (() => 42) as unknown as RedactConfig['replacement'] },
    )
    expect(event.token).toBe('[REDACTED]')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('never leaks the raw value when a pattern replacement throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = redactEvent(
      { path: '/claim/supersecrettoken' },
      {
        builtins: false,
        patterns: [/supersecrettoken/g],
        replacement: () => {
          throw new Error('bad policy')
        },
      },
    )
    expect(event.path).toBe('/claim/[REDACTED]')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})

describe('redactEvent - transform', () => {
  it('mutates the event in place without touching the source', () => {
    const source: Record<string, unknown> = { tenant: 'regulated', query: 'name=alice' }
    const event = redactEvent(source, {
      builtins: false,
      transform: (e) => {
        if (e.tenant === 'regulated') delete e.query
      },
    })
    expect(event).not.toHaveProperty('query')
    expect(source.query).toBe('name=alice')
  })

  it('sees raw values, before the declarative stages run', () => {
    let seen: unknown
    redactEvent(
      { user: { email: 'alice@example.com' } },
      {
        builtins: false,
        paths: ['user.email'],
        transform: (e) => {
          seen = (e.user as Record<string, unknown>).email
        },
      },
    )
    expect(seen).toBe('alice@example.com')
  })

  it('still applies the declarative stages to what it leaves behind', () => {
    const config = defined(resolveRedactConfig({ builtins: ['email'] }), 'redact config')
    const event = redactEvent({ note: 'ping alice@example.com' }, {
      ...config,
      transform: (e) => {
        e.extra = 'ping bob@example.com'
      },
    })
    // A field the hook adds is masked by the built-ins that run after it.
    expect(event.note).toBe('ping a***@***.com')
    expect(event.extra).toBe('ping b***@***.com')
  })

  it('reports a throwing transform and keeps redacting', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const event = redactEvent(
      { password: 'hunter2' },
      {
        builtins: false,
        paths: ['password'],
        transform: () => {
          throw new Error('bad hook')
        },
      },
    )
    expect(event.password).toBe('[REDACTED]')
    expect(error).toHaveBeenCalledWith('[evlog] redact transform failed:', expect.any(Error))
    error.mockRestore()
  })
})

describe('function-valued redact policy across the config bridge', () => {
  it('passes a live function replacement through normalizeRedactConfig', () => {
    const replacement = () => '[x]'
    const config = normalizeRedactConfig({ paths: ['token'], replacement })
    expect(config?.replacement).toBe(replacement)
  })

  it('passes a live transform through normalizeRedactConfig', () => {
    const transform = () => {}
    const config = normalizeRedactConfig({ transform })
    expect(config?.transform).toBe(transform)
  })

  it('detects function-valued policy so config bridges can warn', () => {
    expect(hasFunctionRedactPolicy({ replacement: () => '[x]' })).toBe(true)
    expect(hasFunctionRedactPolicy({ transform: () => {} })).toBe(true)
    expect(hasFunctionRedactPolicy({ paths: ['token'], replacement: '***' })).toBe(false)
    expect(hasFunctionRedactPolicy(true)).toBe(false)
    expect(hasFunctionRedactPolicy(undefined)).toBe(false)
  })

  it('drops function policy when the config is JSON-serialized, as the bridges do', () => {
    const serialized = JSON.parse(JSON.stringify({
      paths: ['token'],
      replacement: () => '[x]',
      transform: () => {},
    })) as Record<string, unknown>

    // The warning is the only signal left at this point — hence hasFunctionRedactPolicy
    // being called before serialization, not after.
    expect(hasFunctionRedactPolicy(serialized)).toBe(false)
    expect(normalizeRedactConfig(serialized)?.replacement).toBeUndefined()
  })

  it('warns when a function-valued policy crosses the bridge', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    prepareRedactForBridge({ replacement: () => '[x]' })
    expect(warn).toHaveBeenCalledWith(FUNCTION_REDACT_POLICY_WARNING)
    warn.mockRestore()
  })
})

describe('RegExp patterns across the config bridge', () => {
  it('rewrites RegExp patterns to source/flags so a JSON round-trip still redacts', () => {
    const redact = { builtins: false, patterns: [/sk_live_\w+/g] }
    prepareRedactForBridge(redact)
    const serialized = JSON.parse(JSON.stringify(redact))

    const resolved = defined(normalizeRedactConfig(serialized), 'redact config')
    expect(resolved.patterns).toHaveLength(1)
    expect(defined(resolved.patterns?.[0], 'patterns[0]').flags).toBe('g')

    const event = redactEvent({ key: 'sk_live_abc123' }, resolved)
    expect(event.key).toBe('[REDACTED]')
  })

  it('keeps patterns intact when the config is passed live, not through the bridge', () => {
    const redact = { builtins: false, patterns: [/sk_live_\w+/g] }
    prepareRedactForBridge(redact)
    const resolved = defined(normalizeRedactConfig(redact), 'redact config')
    expect(defined(resolved.patterns?.[0], 'patterns[0]')).toBeInstanceOf(RegExp)
  })
})

describe('redactEvent - built-in gates', () => {
  const every = defined(
    resolveRedactConfig({ builtins: ['bearer', 'apiKeys', 'privateKey', 'urlPassword', 'iban', 'creditCard', 'email', 'ipv4', 'phone', 'jwt'] }),
    'redact config',
  )

  it.each([
    ['bearer', 'Bearer abcdefgh', 'Bearer ***'],
    ['bearer, mixed case and a tab', 'bEaReR\tabcdefgh', 'Bearer ***'],
    ['apiKeys', 'xoxb-1234567890', 'xoxb-***'],
    ['privateKey', '-----BEGIN PRIVATE KEY-----', '-----BEGIN PRIVATE KEY-----***'],
    ['urlPassword', 'a://:p@', 'a://:***@'],
    ['iban', 'AA00BBBBCCCCDDDD', 'AA00****DDD'],
    ['creditCard', '4111111111111111', '****1111'],
    ['email', 'a@b.co', 'a***@***.co'],
    ['ipv4', '1.1.1.1', '***.***.***.1'],
    ['phone with a country code', '+1111111', '+111******11'],
    ['phone with an area code', '(1)1111', '***11'],
    ['jwt', 'eyJa.b.c', 'eyJ***.***'],
  ])('masks the shortest %s match', (_name, input, masked) => {
    expect(redactEvent({ value: input }, every).value).toBe(masked)
  })

  it('masks a match that only appears after an earlier built-in rewrote the string', () => {
    const redacted = redactEvent({ value: 'Bearer abcdefgh12345678 from 203.0.113.42' }, every)
    expect(redacted.value).toBe('Bearer *** from ***.***.***.42')
  })

  it('returns strings no built-in can match unchanged', () => {
    const source = { method: 'GET', path: '/', duration: '1ms', timestamp: '2026-11-10T12:11:36.367Z', id: '0b0f7d4e-6c1b-4a8e-9d2f-3f6f1c2a9b77' }
    expect(redactEvent(source, every)).toEqual(source)
  })
})

describe('redactEvent - creditCard false positives', () => {
  const config = defined(resolveRedactConfig(true), 'redact config')

  it.each([
    ['spaced', 'Order 1234 5678 1234 5678 shipped'],
    ['dashed', 'ref 1234-5678-1234-5678'],
    ['bare', '9921055064265899'],
  ])('keeps a %s 16-digit number that fails the Luhn checksum', (_name, value) => {
    expect(redactEvent({ value }, config).value).toBe(value)
  })

  it('still masks Luhn-valid card numbers', () => {
    const redacted = redactEvent({ a: '4111111111111111', b: 'Card 4242-4242-4242-4242 declined' }, config)
    expect(redacted).toEqual({ a: '****1111', b: 'Card ****4242 declined' })
  })

  it('keeps all-digit span ids that fail the Luhn checksum (#1372)', () => {
    expect(redactEvent({ spanId: '9921055064265899' }, config).spanId).toBe('9921055064265899')
  })

  it('keeps trace-correlation fields that pass the Luhn checksum, at any depth', () => {
    const source = {
      spanId: '4111111111111111',
      parentSpanId: '4242424242424242',
      traceId: '41111111111111114111111111111111',
      traceContext: {
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-4111111111111111-01',
        spanId: '4111111111111111',
      },
      dd: { trace_id: '4111111111111111', span_id: '4242424242424242', parent_span_id: '4111111111111111' },
    }
    expect(redactEvent(source, config)).toEqual(source)
  })

  it('still scans free text stored under a trace-correlation key', () => {
    const redacted = redactEvent({ spanId: 'card 4111111111111111 from alice@example.com' }, config)
    expect(redacted.spanId).toBe('card ****1111 from a***@***.com')
  })

  it('does not exempt other keys holding a Luhn-valid 16-digit number', () => {
    expect(redactEvent({ requestId: '4111111111111111' }, config).requestId).toBe('****1111')
  })

  it('applies explicit paths and custom patterns to trace-correlation keys', () => {
    const redacted = redactEvent(
      { spanId: '4111111111111111', traceId: 'abc' },
      { paths: ['traceId'], patterns: [/\d{16}/g] },
    )
    expect(redacted).toEqual({ spanId: '[REDACTED]', traceId: '[REDACTED]' })
  })
})

describe('redactEvent - cloning', () => {
  const emails = defined(resolveRedactConfig({ builtins: ['email'] }), 'redact config')

  it('returns a copy that shares no object or array with a plain event', () => {
    const source = { user: { email: 'alice@example.com', tags: ['a', 'b'] }, count: 1, missing: undefined, none: null }
    const redacted = redactEvent(source, emails)

    expect(redacted).toEqual({ user: { email: 'a***@***.com', tags: ['a', 'b'] }, count: 1, missing: undefined, none: null })
    expect(redacted.user).not.toBe(source.user)
    expect(redacted).toHaveProperty('missing')
    expect(source.user.email).toBe('alice@example.com')
  })

  it('keeps one copy for an object referenced twice', () => {
    const shared = { email: 'alice@example.com' }
    const redacted = redactEvent({ actor: shared, target: shared }, emails)

    expect(redacted.actor).toEqual({ email: 'a***@***.com' })
    expect(redacted.actor).toBe(redacted.target)
    expect(shared.email).toBe('alice@example.com')
  })

  it('keeps Date, Map and class instance values as structuredClone copies them', () => {
    class Account {
      email = 'alice@example.com'
    }
    const when = new Date(0)
    const redacted = redactEvent({ when, lookup: new Map([['k', 1]]), account: new Account() }, emails)

    expect(redacted.when).toEqual(when)
    expect(redacted.when).not.toBe(when)
    expect(redacted.lookup).toEqual(new Map([['k', 1]]))
    expect(redacted.account).toEqual({ email: 'a***@***.com' })
  })

  it('keeps holes and named properties of arrays', () => {
    const sparse = ['alice@example.com', , 'x']
    const named: string[] & { note?: string } = ['alice@example.com']
    named.note = 'kept'
    const redacted = redactEvent({ sparse, named }, emails)

    expect(redacted.sparse).toEqual(['a***@***.com', , 'x'])
    expect(1 in defined(redacted.sparse, 'sparse')).toBe(false)
    expect(redacted.named).toHaveProperty('note', 'kept')
  })

  it('replaces a cycle through a Map, a Set or an object with [Circular]', () => {
    const lookup = new Map<string, unknown>([['password', 'hunter2']])
    lookup.set('self', lookup)
    const tags = new Set<unknown>(['alice@example.com'])
    tags.add(tags)
    const node: Record<string, unknown> = { token: 'abc' }
    node.self = node
    const redacted = redactEvent({ lookup, tags, node }, defined(resolveRedactConfig(true), 'redact config'))

    expect([...(redacted.lookup as Map<string, unknown>)]).toEqual([['password', '[REDACTED]'], ['self', '[Circular]']])
    expect([...(redacted.tags as Set<unknown>)]).toEqual(['a***@***.com', '[Circular]'])
    expect(redacted.node).toEqual({ token: '[REDACTED]', self: '[Circular]' })
    expect(lookup.get('self')).toBe(lookup)
  })

  it('copies Maps, Sets and Errors when neither structuredClone nor JSON can copy the event', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const lookup = new Map([['password', 'hunter2']])
    const tags = new Set(['alice@example.com'])
    const error = new Error('failed token=abc')
    const profile = { secret: 's1' }
    const redacted = redactEvent(
      { lookup, tags, error, profile, big: 1n, handler: () => {} },
      defined(resolveRedactConfig(true), 'redact config'),
    )

    expect([...(redacted.lookup as Map<string, string>)]).toEqual([['password', '[REDACTED]']])
    expect([...(redacted.tags as Set<string>)]).toEqual(['a***@***.com'])
    expect((redacted.error as Error).message).toBe('failed token=[REDACTED]')
    expect(redacted.profile).toEqual({ secret: '[REDACTED]' })
    expect(redacted.big).toBe(1n)
    expect(lookup.get('password')).toBe('hunter2')
    expect([...tags]).toEqual(['alice@example.com'])
    expect(error.message).toBe('failed token=abc')
    expect(profile.secret).toBe('s1')
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })

  it('cuts a cycle the transform adds', () => {
    const redacted = redactEvent({ password: 'hunter2' }, defined(resolveRedactConfig({
      transform: (event) => {
        event.lookup = new Map([['self', event]])
      },
    }), 'redact config'))

    expect(redacted.password).toBe('[REDACTED]')
    expect([...(redacted.lookup as Map<string, unknown>)]).toEqual([['self', '[Circular]']])
  })

  it('visits a Map shared by many paths once when cutting cycles', () => {
    let level: Map<string, unknown> = new Map([['leaf', 1]])
    for (let i = 0; i < 40; i++) level = new Map([['a', level], ['b', level]])
    const redacted = redactEvent({ level }, {})

    expect(redacted.level).toBeInstanceOf(Map)
  })

  it('leaves built-ins the last-resort copy keeps by reference untouched', () => {
    const when = Object.assign(new Date(0), { name: 'Error', message: 'token=abc', password: 'hunter2' })
    redactEvent({ when, big: 1n, handler: () => {} }, defined(resolveRedactConfig(true), 'redact config'))

    expect(when.message).toBe('token=abc')
    expect(when.password).toBe('hunter2')
  })

  it('keeps a non-enumerable toJSON in the last-resort copy', () => {
    const profile = { secret: 's1', internal: 'kept out of JSON' }
    Object.defineProperty(profile, 'toJSON', { value: () => ({ secret: '[OMITTED]' }), enumerable: false })
    const redacted = redactEvent({ profile, big: 1n, handler: () => {} }, defined(resolveRedactConfig(true), 'redact config'))

    expect(JSON.stringify(redacted.profile)).toBe('{"secret":"[OMITTED]"}')
    expect(profile.secret).toBe('s1')
  })

  it('keeps an own __proto__ key as a field', () => {
    const source: Record<string, unknown> = JSON.parse('{"__proto__":{"email":"alice@example.com"},"email":"bob@example.com"}')
    const redacted = redactEvent(source, emails)

    expect(Object.getPrototypeOf(redacted)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(redacted, '__proto__')?.value).toEqual({ email: 'a***@***.com' })
    expect(redacted.email).toBe('b***@***.com')
  })
})

describe('redactEvent - Map and Set values', () => {
  const config = defined(resolveRedactConfig({ paths: ['apiKey'] }), 'redact config')

  it('matches string Map keys like field keys and masks or walks the values', () => {
    const lookup = new Map<unknown, unknown>([
      ['password', 'hunter2'],
      ['apiKey', 'k_123'],
      ['email', 'alice@example.com'],
      ['profile', { token: 'abc', contact: 'bob@example.com' }],
      [42, 'carol@example.com'],
      ['keep', 'ok'],
    ])
    const redacted = redactEvent({ lookup }, config).lookup as Map<unknown, unknown>

    expect([...redacted]).toEqual([
      ['password', '[REDACTED]'],
      ['apiKey', '[REDACTED]'],
      ['email', 'a***@***.com'],
      ['profile', { token: '[REDACTED]', contact: 'b***@***.com' }],
      [42, 'c***@***.com'],
      ['keep', 'ok'],
    ])
  })

  it('masks Set values in order and walks object values', () => {
    const tags = new Set<unknown>(['alice@example.com', 'plain', { password: 'hunter2' }])
    const redacted = redactEvent({ tags }, config).tags as Set<unknown>

    expect(redacted).toBeInstanceOf(Set)
    expect([...redacted]).toEqual(['a***@***.com', 'plain', { password: '[REDACTED]' }])
  })

  it('applies custom patterns to Map and Set values', () => {
    const patterns = defined(resolveRedactConfig({ builtins: false, patterns: [/sk_\w+/g] }), 'redact config')
    const redacted = redactEvent({
      lookup: new Map([['key', 'use sk_live1']]),
      tags: new Set(['sk_test2', 'plain']),
    }, patterns)

    expect([...(redacted.lookup as Map<string, string>)]).toEqual([['key', 'use [REDACTED]']])
    expect([...(redacted.tags as Set<string>)]).toEqual(['[REDACTED]', 'plain'])
  })

  it('redacts secret URL parameters in Map and Set strings', () => {
    const redacted = redactEvent({
      lookup: new Map([['callback', 'https://app.example.com/cb?code=c1&access_token=abc']]),
      tags: new Set(['https://app.example.com/cb#token=xyz']),
    }, config)

    expect([...(redacted.lookup as Map<string, string>)]).toEqual([['callback', 'https://app.example.com/cb?code=c1&access_token=[REDACTED]']])
    expect([...(redacted.tags as Set<string>)]).toEqual(['https://app.example.com/cb#token=[REDACTED]'])
  })

  it('does not mutate the source Map or Set', () => {
    const profile = { token: 'abc' }
    const lookup = new Map<string, unknown>([['password', 'hunter2'], ['profile', profile]])
    const tags = new Set(['alice@example.com'])
    redactEvent({ lookup, tags }, config)

    expect(lookup.get('password')).toBe('hunter2')
    expect(profile.token).toBe('abc')
    expect([...tags]).toEqual(['alice@example.com'])
  })
})

describe('redactEvent - error text', () => {
  const redact = (event: Record<string, unknown>, input: Parameters<typeof resolveRedactConfig>[0] = true) =>
    redactEvent(event, defined(resolveRedactConfig(input), 'redact config'))

  it('replaces secret-key values in a serialized error message, stack and cause', () => {
    const error = {
      name: 'Error',
      message: 'login failed password=hunter2 token=plain-token-value user=bob',
      stack: 'Error: login failed password=hunter2 token=plain-token-value user=bob\n    at handler (app.ts:1:1)',
      cause: { name: 'Error', message: 'upstream client_secret="s3cr3t value"', stack: undefined },
    }

    expect(redact({ error }).error).toEqual({
      name: 'Error',
      message: 'login failed password=[REDACTED] token=[REDACTED] user=bob',
      stack: 'Error: login failed password=[REDACTED] token=[REDACTED] user=bob\n    at handler (app.ts:1:1)',
      cause: { name: 'Error', message: 'upstream client_secret="[REDACTED]"', stack: undefined },
    })
    expect(error.message).toContain('password=hunter2')
  })

  it('replaces values of configured path keys, including JSON-quoted keys', () => {
    const error = { name: 'Error', message: 'rejected {"apiKey":"k_123","region":"eu"} order_ref = A1 note=x' }

    expect(redact({ error }, { builtins: false, paths: ['apiKey', '*_ref'] }).error).toEqual({
      name: 'Error',
      message: 'rejected {"apiKey":"[REDACTED]","region":"eu"} order_ref = [REDACTED] note=x',
    })
  })

  it('leaves free text outside errors as it is', () => {
    const event = { note: 'password=hunter2', log: { message: 'token=abc' } }
    expect(redact(event)).toEqual(event)
  })

  it('redacts a cloned Error instance, its stack and its cause without mutating the original', () => {
    const cause = new Error('upstream token=abc')
    const error = new Error('failed for alice@example.com password=hunter2', { cause })
    const redacted = redact({ error }).error as Error

    expect(redacted).toBeInstanceOf(Error)
    expect(redacted.message).toBe('failed for a***@***.com password=[REDACTED]')
    expect(redacted.stack).not.toContain('hunter2')
    expect((redacted.cause as Error).message).toBe('upstream token=[REDACTED]')
    expect(error.message).toBe('failed for alice@example.com password=hunter2')
    expect(cause.message).toBe('upstream token=abc')
  })

  it('passes the value, the field path and the key to a function replacement', () => {
    const error = { name: 'Error', message: 'failed password=hunter2' }
    const redacted = redact({ error }, {
      builtins: ['secrets'],
      replacement: (value, ctx) => `<${ctx.path}:${ctx.key}:${String(value)}>`,
    })

    expect((redacted.error as Record<string, unknown>).message).toBe('failed password=<error.message:password:hunter2>')
  })

  it('replaces a whole quoted value, with escaped quotes and above 1,024 characters', () => {
    const long = 'x'.repeat(2000)
    const message = `rejected ${JSON.stringify({ password: `a"b-${long}`, user: 'bob' })}`
    const redacted = redact({ error: { name: 'Error', message } }).error as Record<string, unknown>

    expect(redacted.message).toBe('rejected {"password":"[REDACTED]","user":"bob"}')
  })

  it('replaces an unclosed quoted value up to the end of the line', () => {
    const error = { name: 'Error', message: 'failed token="abc def\nnext line' }
    expect((redact({ error }).error as Record<string, unknown>).message).toBe('failed token="[REDACTED]\nnext line')
  })

  it('replaces a whole bare value, delimiters included', () => {
    const error = { name: 'Error', message: 'failed password=cred,a;b=c&d next' }
    expect((redact({ error }).error as Record<string, unknown>).message).toBe('failed password=[REDACTED] next')
  })

  it('reaches pairs inside the value of another key', () => {
    const error = { name: 'Error', message: 'fetch failed url=https://host/?a=1&token=abc data="secret=s1 x" done' }
    expect((redact({ error }).error as Record<string, unknown>).message)
      .toBe('fetch failed url=https://host/?a=1&token=[REDACTED] data="secret=[REDACTED] x" done')
  })

  it('runs after custom patterns, so a pattern sees the whole credential', () => {
    const error = { name: 'Error', message: 'failed password=cred a' }
    const redacted = redact({ error }, { builtins: ['secrets'], patterns: [/cred \w+/g], replacement: '<hidden>' })

    expect((redacted.error as Record<string, unknown>).message).toBe('failed password=<hidden>')
  })

  it('replaces a bare value that starts with =', () => {
    const error = { name: 'Error', message: 'failed token==abc next' }
    expect((redact({ error }).error as Record<string, unknown>).message).toBe('failed token=[REDACTED] next')
  })

  it('finishes when a function replacement redacts another error while it runs', () => {
    const nested = defined(resolveRedactConfig({ builtins: ['secrets'] }), 'redact config')
    const error = { name: 'Error', message: 'failed token=1 password=2' }
    const redacted = redact({ error }, {
      builtins: ['secrets'],
      replacement: () => {
        redactEvent({ error: { name: 'Error', message: 'status=ok' } }, nested)
        return '<hidden>'
      },
    })

    expect((redacted.error as Record<string, unknown>).message).toBe('failed token=<hidden> password=<hidden>')
  })

  it('stays linear on long error text', () => {
    const config = defined(resolveRedactConfig({ builtins: ['secrets'], paths: ['apiKey'] }), 'redact config')
    const inputs: Array<(n: number) => string> = [
      n => 'password="a '.repeat(2000 * n),
      n => 'x='.repeat(5000 * n),
      n => `token=${'a'.repeat(20000 * n)}`,
      n => `a="${'x'.repeat(20000 * n)}`,
      n => `url=${'a'.repeat(20000 * n)}`,
      n => 'a="b=\'c '.repeat(2000 * n),
    ]
    for (const input of inputs) {
      expectLinearTime(value => redactEvent({ error: { name: 'Error', message: value } }, config), input, input(1).slice(0, 16))
    }
  })
})
