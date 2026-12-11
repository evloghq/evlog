import { DatabaseSync } from 'node:sqlite'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuditLog, memoryAuditStore, sqlAuditStore } from '../../src/audit-log'
import type { AuditStore } from '../../src/audit-log'
import { buildAuditFields } from '../../src/audit'
import { composeDrains } from '../../src/shared/compose'
import { createRequestLogger, initLogger } from '../../src/logger'
import type { AuditActor, AuditFields, WideEvent } from '../../src/types'
import { defined } from '../helpers/defined'

const alice: AuditActor = { type: 'user', id: 'usr_alice', email: 'alice@acme.com' }
const token: AuditActor = { type: 'api', id: 'key_1', onBehalfOf: { type: 'user', id: 'usr_alice' } }

function sqliteStore(): AuditStore {
  const db = new DatabaseSync(':memory:')
  return sqlAuditStore({ dialect: 'sqlite', query: (sql, params) => Promise.resolve(db.prepare(sql).all(...params)) })
}

// PGlite takes about a second to start, so the file shares one database and each store gets its own schema.
const pg = new PGlite()
let postgresStores = 0

function postgresStore(): AuditStore {
  const schema = `store_${++postgresStores}`
  const created = pg.exec(`CREATE SCHEMA ${schema}`)
  return sqlAuditStore({
    dialect: 'postgres',
    query: async (sql, params) => {
      await created
      return pg.transaction(async (tx) => {
        await tx.exec(`SET LOCAL search_path TO ${schema}`)
        return (await tx.query(sql, params)).rows
      })
    },
  })
}

beforeAll(() => pg.waitReady)
afterAll(() => pg.close())

function daysAgo(days: number, action: string): AuditFields {
  return { ...buildAuditFields({ action, actor: alice, tenantId: 'team_a' }), timestamp: new Date(Date.now() - days * 86_400_000).toISOString() }
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe.each([
  { name: 'memoryAuditStore', create: memoryAuditStore },
  { name: 'sqlAuditStore (SQLite)', create: sqliteStore },
  { name: 'sqlAuditStore (Postgres)', create: postgresStore },
])('createAuditLog with $name', ({ create }) => {
  it('stores what log.audit() records and pages through one tenant, newest first', async () => {
    const vendor: WideEvent[] = []
    const auditLog = createAuditLog({ store: create() })
    initLogger({ pretty: false, redact: true, drain: composeDrains([({ event }) => void vendor.push(event), auditLog.drain]) })
    const log = createRequestLogger({ requestId: 'req_1', method: 'POST', path: '/api/projects' })

    for (const id of ['p1', 'p2', 'p3', 'p4', 'p5']) {
      await log.audit({ action: 'project.create', actor: alice, target: { type: 'project', id }, tenantId: 'team_a', context: { ip: '203.0.113.7' } })
    }
    await log.audit({ action: 'project.create', actor: token, target: { type: 'project', id: 'p6' }, tenantId: 'team_b' })
    await log.audit({ action: 'system.boot', actor: { type: 'system', id: 'cron' } })

    const first = await auditLog.list({ tenantId: 'team_a', limit: 2 })
    const second = await auditLog.list({ tenantId: 'team_a', limit: 2, cursor: defined(first.nextCursor) })
    const last = await auditLog.list({ tenantId: 'team_a', limit: 2, cursor: defined(second.nextCursor) })

    expect([...first.records, ...second.records, ...last.records].map(r => r.target?.id)).toEqual(['p5', 'p4', 'p3', 'p2', 'p1'])
    expect(last.nextCursor).toBeNull()
    expect([first.total, last.total]).toEqual([5, 5])
    expect(first.records[0]).toMatchObject({ actor: { email: 'alice@acme.com' }, context: { ip: '203.0.113.7', requestId: 'req_1' } })
    expect(defined(vendor[0]).audit?.actor.email).toBe('a***@***.com')
    expect((await auditLog.list({ tenantId: 'team_b' })).records.map(r => r.actor)).toEqual([token])
    expect(await auditLog.list({ tenantId: 'team_c' })).toEqual({ records: [], nextCursor: null, total: 0 })
  })

  it('applies every filter within the tenant', async () => {
    const auditLog = createAuditLog({ store: create() })
    initLogger({ pretty: false, redact: false, drain: auditLog.drain })
    const log = createRequestLogger({})
    await log.audit({ action: 'project.delete', actor: alice, target: { type: 'project', id: 'p1' }, tenantId: 'team_a' })
    await log.audit.deny('not an owner', { action: 'project.delete', actor: token, target: { type: 'project', id: 'p2' }, tenantId: 'team_a' })
    await log.audit({ action: 'project.create', actor: token, target: { type: 'project', id: 'p2' }, tenantId: 'team_a' })
    await log.audit({ action: 'project.delete', actor: alice, target: { type: 'project', id: 'p1' }, tenantId: 'team_b' })

    const ids = async (query: Parameters<typeof auditLog.list>[0]) => (await auditLog.list(query)).records.map(r => `${r.action}:${r.target?.id}:${r.outcome}`)

    expect(await ids({ tenantId: 'team_a', action: 'project.delete' })).toEqual(['project.delete:p2:denied', 'project.delete:p1:success'])
    expect(await ids({ tenantId: 'team_a', outcome: 'denied' })).toEqual(['project.delete:p2:denied'])
    expect(await ids({ tenantId: 'team_a', actor: { type: 'api' } })).toEqual(['project.create:p2:success', 'project.delete:p2:denied'])
    expect(await ids({ tenantId: 'team_a', actor: { id: 'usr_alice' } })).toEqual(['project.delete:p1:success'])
    expect(await ids({ tenantId: 'team_a', target: { type: 'project', id: 'p2' }, action: 'project.create' })).toEqual(['project.create:p2:success'])
    expect((await auditLog.list({ tenantId: 'team_b', action: 'project.delete' })).total).toBe(1)
  })

  it('keeps one copy of a record written twice', async () => {
    const store = create()
    const auditLog = createAuditLog({ store })
    const record = buildAuditFields({ action: 'token.create', actor: alice, tenantId: 'team_a' })

    await store.write(record)
    await store.write({ ...record, action: 'tampered' })

    expect(await auditLog.list({ tenantId: 'team_a' })).toEqual({ records: [record], nextCursor: null, total: 1 })
  })

  it('stores a record holding NUL and a lone surrogate, and finds it by its target', async () => {
    const store = create()
    const auditLog = createAuditLog({ store })
    const record = buildAuditFields({ action: 'project.read', actor: alice, tenantId: 'team_a', target: { type: 'project', id: 'p1\0' }, metadata: { name: 'a\uD800b' } })

    await store.write(record)

    expect(await auditLog.list({ tenantId: 'team_a', target: { id: 'p1\0' } })).toEqual({ records: [record], nextCursor: null, total: 1 })
  })

  it('deletes only the records older than retention', async () => {
    const store = create()
    const auditLog = createAuditLog({ store, retention: '30d' })
    for (const record of [daysAgo(31, 'expired'), daysAgo(29, 'kept'), daysAgo(0, 'today')]) await store.write(record)

    expect(await auditLog.prune()).toBe(1)
    expect((await auditLog.list({ tenantId: 'team_a' })).records.map(r => r.action)).toEqual(['today', 'kept'])
  })

  it('deletes a backlog larger than one batch', async () => {
    const store = create()
    const auditLog = createAuditLog({ store, retention: '30d' })
    for (let i = 0; i < 1500; i++) await store.write(daysAgo(40, 'expired'))
    await store.write(daysAgo(1, 'kept'))

    expect(await auditLog.prune()).toBe(1500)
    expect(await auditLog.list({ tenantId: 'team_a' })).toMatchObject({ records: [{ action: 'kept' }], total: 1 })
  })
})

function failingWrites(store: AuditStore, failures: number): AuditStore {
  return { ...store, write: record => (failures-- > 0 ? Promise.reject(new Error('connection reset')) : store.write(record)) }
}

describe('createAuditLog', () => {
  it('stores a record whose first two writes fail', async () => {
    vi.useFakeTimers()
    const store = memoryAuditStore()
    const onError = vi.fn()
    const auditLog = createAuditLog({ store: failingWrites(store, 2), onError })
    initLogger({ pretty: false, redact: false, drain: auditLog.drain })

    const recorded = createRequestLogger({}).audit({ action: 'secret.read', actor: alice, tenantId: 'team_a' })
    await vi.runAllTimersAsync()
    await recorded

    expect((await auditLog.list({ tenantId: 'team_a' })).records.map(r => r.action)).toEqual(['secret.read'])
    expect(onError).not.toHaveBeenCalled()
  })

  it('hands a record it could not store to onError and lets the next drain run', async () => {
    vi.useFakeTimers()
    const onError = vi.fn()
    const auditLog = createAuditLog({ store: failingWrites(memoryAuditStore(), 3), onError })
    const after: WideEvent[] = []
    initLogger({
      pretty: false,
      redact: false,
      drain: async (ctx) => {
        await auditLog.drain(ctx)
        after.push(ctx.event)
      },
    })

    const recorded = createRequestLogger({}).audit({ action: 'secret.read', actor: alice, tenantId: 'team_a' })
    await vi.runAllTimersAsync()
    await recorded

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(new Error('connection reset'), expect.objectContaining({ action: 'secret.read', tenantId: 'team_a' }))
    expect(after.map(event => event.audit?.action)).toEqual(['secret.read'])
    expect((await auditLog.list({ tenantId: 'team_a' })).total).toBe(0)
  })

  it('hands a failed delete of expired records to onError without a record', async () => {
    const failure = new Error('lock timeout')
    const onError = vi.fn()
    const auditLog = createAuditLog({ store: { ...memoryAuditStore(), prune: () => Promise.reject(failure) }, retention: '1d', onError })
    initLogger({ pretty: false, redact: false, drain: auditLog.drain })

    await createRequestLogger({}).audit({ action: 'secret.read', actor: alice, tenantId: 'team_a' })

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure, undefined))
    expect((await auditLog.list({ tenantId: 'team_a' })).total).toBe(1)
  })

  it('deletes expired records from the drain at most once an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const store = memoryAuditStore()
    const auditLog = createAuditLog({ store, retention: '1d' })
    initLogger({ pretty: false, redact: false, drain: auditLog.drain })
    const log = createRequestLogger({})
    const actions = async () => (await auditLog.list({ tenantId: 'team_a', limit: 100 })).records.map(r => r.action).sort()

    await store.write(daysAgo(2, 'expired.first'))
    await log.audit({ action: 'first', actor: alice, tenantId: 'team_a' })
    await store.write(daysAgo(2, 'expired.second'))
    vi.advanceTimersByTime(59 * 60_000)
    await log.audit({ action: 'second', actor: alice, tenantId: 'team_a' })
    expect(await actions()).toEqual(['expired.second', 'first', 'second'])

    vi.advanceTimersByTime(2 * 60_000)
    await log.audit({ action: 'third', actor: alice, tenantId: 'team_a' })
    expect(await actions()).toEqual(['first', 'second', 'third'])
  })

  it('rejects a list without a tenant, a limit outside 1 to 100, and a retention it cannot read', async () => {
    const auditLog = createAuditLog({ store: memoryAuditStore() })

    await expect(auditLog.list({} as { tenantId: string })).rejects.toThrow('needs a tenantId')
    for (const limit of [0, 101, 2.5]) {
      await expect(auditLog.list({ tenantId: 'team_a', limit })).rejects.toThrow('limit must be an integer from 1 to 100')
    }
    for (const retention of ['30', '0d', '1.5d', '2w']) {
      expect(() => createAuditLog({ store: memoryAuditStore(), retention: retention as '30d' })).toThrow('retention must be')
    }
  })
})

describe('sqlAuditStore', () => {
  it('skips creating the table when createTable is false', async () => {
    const db = new DatabaseSync(':memory:')
    const statements: string[] = []
    const store = sqlAuditStore({
      dialect: 'sqlite',
      createTable: false,
      query: (sql, params) => {
        statements.push(sql.split(' ', 2).join(' '))
        return Promise.resolve(db.prepare(sql).all(...params))
      },
    })

    await expect(store.write(buildAuditFields({ action: 'token.create', actor: alice }))).rejects.toThrow('no such table: evlog_audit')
    expect(statements).toEqual(['INSERT INTO'])
  })

  it('reports a query that does not resolve to rows', async () => {
    const store = sqlAuditStore({ dialect: 'postgres', query: () => Promise.resolve({ rows: [] }) })

    await expect(store.list({ tenantId: 'team_a', limit: 10 })).rejects.toThrow('must resolve to an array of rows')
  })
})
