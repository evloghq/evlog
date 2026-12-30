import type { AuditActor, AuditFields } from './types'
import type { DrainFn } from './audit'
import { getAuditRecord } from './shared/audit-fields'

/** Which records {@link AuditLog.list} returns. Every filter you set must match. */
export interface AuditQuery {
  /** The tenant whose records to return. Records of other tenants, or with no tenant, are never returned. */
  tenantId: string
  action?: string
  outcome?: AuditFields['outcome']
  actor?: { type?: AuditActor['type'], id?: string }
  target?: { type?: string, id?: string }
  /** The `nextCursor` of the previous page. */
  cursor?: string
  /** Records per page, from 1 to 100. @default 50 */
  limit?: number
}

/** One page of {@link AuditLog.list}. */
export interface AuditPage {
  /** Newest first. */
  records: AuditFields[]
  /** Pass it as `cursor` to read the next page; `null` on the last one. */
  nextCursor: string | null
  /** How many records match the query, across every page. */
  total: number
}

/**
 * Where an {@link AuditLog} keeps its records. `memoryAuditStore()` and
 * `sqlAuditStore()` implement it; implement it yourself for another database.
 */
export interface AuditStore {
  /** Store one record. A record whose `id` is already stored stays as it is. */
  write: (record: AuditFields) => Promise<void>
  /** Up to `limit` records that match the query, ordered by `id` descending, with an `id` below `cursor` when it is set. */
  list: (query: AuditQuery & { limit: number }) => Promise<AuditFields[]>
  /** How many records match the query. `cursor` and `limit` are never set. */
  count: (query: AuditQuery) => Promise<number>
  /** Delete up to `limit` of the records whose `timestamp` is before `date`, and resolve to how many it deleted. */
  prune: (date: Date, limit: number) => Promise<number>
}

/** Options for {@link createAuditLog}. */
export interface AuditLogOptions {
  store: AuditStore
  /**
   * How long to keep each record, in days, hours or minutes: `'30d'`, `'12h'`,
   * `'90m'`. The drain deletes expired records at most once an hour, so a record
   * can outlive it by an hour. Leave it unset to keep every record.
   */
  retention?: `${number}d` | `${number}h` | `${number}m`
  /**
   * Called with the error and the record when the store fails to write a record
   * three times in a row, and with the error alone when deleting expired records
   * fails. Use it to alert, or to keep the record somewhere else and write it
   * again later: `write` ignores a record it already has. @default console.error
   */
  onError?: (error: unknown, record?: AuditFields) => void | Promise<void>
}

/** The audit log of an app: what {@link createAuditLog} returns. */
export interface AuditLog {
  /**
   * Register it like any drain. It stores every record `log.audit()` and
   * `audit()` make, and `await log.audit()` waits for the write. It retries a
   * failed write twice and never throws, so the drains after it still run.
   */
  drain: DrainFn
  /** One page of a tenant's records, newest first. */
  list: (query: AuditQuery) => Promise<AuditPage>
  /** Delete the records older than `retention` now, such as from a cron, and resolve to how many it deleted. Does nothing without `retention`. */
  prune: () => Promise<number>
}

const RETENTION_UNITS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 }
const PRUNE_INTERVAL_MS = 3_600_000
const PRUNE_BATCH = 1000
const RETRY_DELAYS_MS = [250, 1000]

function reportError(error: unknown, record?: AuditFields): void {
  if (record) console.error(`[evlog/audit] Failed to store audit record ${record.id} (${record.action}):`, error)
  else console.error('[evlog/audit] Failed to delete expired audit records:', error)
}

/**
 * Keep every audit record in a store, list each tenant's records, and delete
 * them once `retention` has passed, without a cron.
 *
 * @example
 * ```ts
 * import { createAuditLog, sqlAuditStore } from 'evlog'
 *
 * export const auditLog = createAuditLog({
 *   store: sqlAuditStore({ dialect: 'postgres', query: (sql, params) => pool.query(sql, params).then(r => r.rows) }),
 *   retention: '30d',
 * })
 *
 * // server/plugins/evlog.ts
 * nitroApp.hooks.hook('evlog:drain', auditLog.drain)
 *
 * // GET /api/teams/:id/audit
 * return auditLog.list({ tenantId: team.id, cursor: query.cursor })
 * ```
 */
export function createAuditLog(options: AuditLogOptions): AuditLog {
  const { store, onError = reportError } = options
  const retentionMs = options.retention === undefined ? undefined : parseRetention(options.retention)
  let nextPruneAt = 0

  async function report(error: unknown, record?: AuditFields): Promise<void> {
    try {
      await onError(error, record)
    } catch (onErrorFailure) {
      console.error('[evlog/audit] onError failed:', onErrorFailure)
    }
  }

  async function write(record: AuditFields): Promise<void> {
    for (const delay of [...RETRY_DELAYS_MS, undefined]) {
      try {
        return await store.write(record)
      } catch (error) {
        if (delay === undefined) return report(error, record)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }

  async function prune(): Promise<number> {
    if (retentionMs === undefined) return 0
    const before = new Date(Date.now() - retentionMs)
    let total = 0
    let deleted: number
    do {
      deleted = await store.prune(before, PRUNE_BATCH)
      total += deleted
    } while (deleted === PRUNE_BATCH)
    return total
  }

  return {
    async drain({ event }) {
      const record = getAuditRecord(event)
      if (!record) return
      await write(record)
      if (retentionMs === undefined || Date.now() < nextPruneAt) return
      nextPruneAt = Date.now() + PRUNE_INTERVAL_MS
      // Not awaited: a large backlog would hold up the request whose record triggered it.
      prune().catch(error => report(error))
    },
    async list({ cursor, limit = 50, ...filters }) {
      if (typeof filters.tenantId !== 'string' || filters.tenantId === '') {
        throw new TypeError('[evlog/audit] list() needs a tenantId')
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new RangeError(`[evlog/audit] limit must be an integer from 1 to 100, got ${limit}`)
      }
      const [records, total] = await Promise.all([store.list({ ...filters, cursor, limit: limit + 1 }), store.count(filters)])
      const page = records.slice(0, limit)
      return { records: page, nextCursor: records.length > limit ? page[limit - 1].id : null, total }
    },
    prune,
  }
}

function parseRetention(retention: string): number {
  const match = /^(\d+)([dhm])$/.exec(retention)
  if (!match || Number(match[1]) === 0) {
    throw new TypeError(`[evlog/audit] retention must be a whole number of days, hours or minutes, such as '30d', got '${retention}'`)
  }
  return Number(match[1]) * RETENTION_UNITS[match[2]]
}

function matches(record: AuditFields, query: AuditQuery): boolean {
  return record.tenantId === query.tenantId
    && (query.action === undefined || record.action === query.action)
    && (query.outcome === undefined || record.outcome === query.outcome)
    && (query.actor?.type === undefined || record.actor.type === query.actor.type)
    && (query.actor?.id === undefined || record.actor.id === query.actor.id)
    && (query.target?.type === undefined || record.target?.type === query.target.type)
    && (query.target?.id === undefined || record.target?.id === query.target.id)
}

/**
 * An {@link AuditStore} that holds records in memory, for tests and local
 * development. Records are copied through JSON, as a database would store them.
 */
export function memoryAuditStore(): AuditStore {
  const records = new Map<string, AuditFields>()
  return {
    write(record) {
      if (!records.has(record.id)) records.set(record.id, JSON.parse(JSON.stringify(record)))
      return Promise.resolve()
    },
    list({ cursor, limit, ...query }) {
      return Promise.resolve([...records.values()]
        .filter(record => matches(record, query) && (cursor === undefined || record.id < cursor))
        .sort((a, b) => (a.id < b.id ? 1 : -1))
        .slice(0, limit))
    },
    count(query) {
      let total = 0
      for (const record of records.values()) if (matches(record, query)) total++
      return Promise.resolve(total)
    },
    prune(date, limit) {
      const cutoff = date.toISOString()
      let deleted = 0
      for (const [id, record] of records) {
        if (deleted === limit) break
        if (record.timestamp < cutoff && records.delete(id)) deleted++
      }
      return Promise.resolve(deleted)
    },
  }
}

/** Options for {@link sqlAuditStore}. */
export interface SqlAuditStoreOptions {
  dialect: 'postgres' | 'sqlite'
  /**
   * Run one statement with its parameters, `$1` style for Postgres and `?` for
   * SQLite, and resolve to the rows it returns as objects keyed by column name.
   */
  query: (sql: string, params: (string | number | null)[]) => Promise<unknown>
  /** Create the `evlog_audit` table and its indexes before the first statement. Set `false` when a migration creates them. @default true */
  createTable?: boolean
}

const COLUMNS = 'id, tenant_id, created_at, action, outcome, actor_type, actor_id, target_type, target_id, record'

/**
 * An {@link AuditStore} in the `evlog_audit` table of a Postgres or SQLite
 * database, through any driver: pass a `query` function that runs one statement.
 * Filters, ordering and retention use indexed columns; the full record is kept
 * in the `record` column.
 *
 * @example
 * ```ts
 * sqlAuditStore({ dialect: 'postgres', query: (sql, params) => pool.query(sql, params).then(r => r.rows) }) // pg
 * sqlAuditStore({ dialect: 'postgres', query: (sql, params) => client.unsafe(sql, params) }) // postgres.js
 * sqlAuditStore({ dialect: 'sqlite', query: (sql, params) => env.DB.prepare(sql).bind(...params).all().then(r => r.results) }) // D1
 * ```
 */
export function sqlAuditStore(options: SqlAuditStoreOptions): AuditStore {
  const postgres = options.dialect === 'postgres'
  let setup: Promise<void> | undefined

  async function createTable(): Promise<void> {
    // `json`, not `jsonb`: jsonb rejects \u0000 and lone surrogates, which a record can hold and JSON.stringify writes.
    await options.query(`CREATE TABLE IF NOT EXISTS evlog_audit (id text PRIMARY KEY, tenant_id text, created_at text NOT NULL, action text NOT NULL, outcome text NOT NULL, actor_type text NOT NULL, actor_id text NOT NULL, target_type text, target_id text, record ${postgres ? 'json' : 'text'} NOT NULL)`, [])
    await options.query('CREATE INDEX IF NOT EXISTS evlog_audit_tenant_id ON evlog_audit (tenant_id, id)', [])
    await options.query('CREATE INDEX IF NOT EXISTS evlog_audit_created_at ON evlog_audit (created_at)', [])
  }

  async function run(sql: string, params: (string | number | null)[]): Promise<unknown> {
    if (options.createTable !== false) {
      // Two instances creating the table at once can fail one CREATE in Postgres; the retry finds the table.
      setup ??= createTable().catch(createTable).catch((error: unknown) => {
        setup = undefined
        throw error
      })
      await setup
    }
    return options.query(sql, params)
  }

  async function select(sql: string, params: (string | number | null)[]): Promise<Record<string, unknown>[]> {
    const rows = await run(sql, params)
    if (!Array.isArray(rows)) throw new TypeError('[evlog/audit] The sqlAuditStore query must resolve to an array of rows, such as `result.rows` with node-postgres')
    return rows
  }

  function where(query: AuditQuery, params: (string | number | null)[]): string {
    const conditions: string[] = []
    const add = (column: string, operator: string, value: string | undefined) => {
      if (value === undefined) return
      params.push(columnValue(value))
      conditions.push(`${column} ${operator} ${postgres ? `$${params.length}` : '?'}`)
    }
    add('tenant_id', '=', query.tenantId)
    add('action', '=', query.action)
    add('outcome', '=', query.outcome)
    add('actor_type', '=', query.actor?.type)
    add('actor_id', '=', query.actor?.id)
    add('target_type', '=', query.target?.type)
    add('target_id', '=', query.target?.id)
    add('id', '<', query.cursor)
    return conditions.join(' AND ')
  }

  return {
    async write(record) {
      const values = COLUMNS.split(', ').map((_, i) => (postgres ? `$${i + 1}` : '?'))
      if (postgres) values[values.length - 1] += '::json'
      await run(`INSERT INTO evlog_audit (${COLUMNS}) VALUES (${values.join(', ')}) ON CONFLICT (id) DO NOTHING`, [
        record.id,
        columnValue(record.tenantId),
        record.timestamp,
        columnValue(record.action),
        columnValue(record.outcome),
        columnValue(record.actor.type),
        columnValue(record.actor.id),
        columnValue(record.target?.type),
        columnValue(record.target?.id),
        JSON.stringify(record),
      ])
    },
    async list({ limit, ...query }) {
      const params: (string | number | null)[] = []
      const conditions = where(query, params)
      params.push(limit)
      const rows = await select(`SELECT record FROM evlog_audit WHERE ${conditions} ORDER BY id DESC LIMIT ${postgres ? `$${params.length}` : '?'}`, params)
      return rows.map(row => (typeof row.record === 'string' ? JSON.parse(row.record) : row.record) as AuditFields)
    },
    async count(query) {
      const params: (string | number | null)[] = []
      const [row] = await select(`SELECT count(*) AS total FROM evlog_audit WHERE ${where(query, params)}`, params)
      return Number(row.total)
    },
    async prune(date, limit) {
      const [before, max] = postgres ? ['$1', '$2'] : ['?', '?']
      const rows = await select(`DELETE FROM evlog_audit WHERE id IN (SELECT id FROM evlog_audit WHERE created_at < ${before} LIMIT ${max}) RETURNING id`, [date.toISOString(), limit])
      return rows.length
    },
  }
}

/** Postgres refuses NUL in text, so the filter columns hold U+FFFD instead; `record` keeps the original. */
function columnValue(value: string | undefined): string | null {
  return value === undefined ? null : value.replaceAll('\0', '\uFFFD')
}
