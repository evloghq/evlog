---
"evlog": minor
---

Adds `createAuditLog({ store, retention })`, an audit log kept in your own database. Register `auditLog.drain` and it stores every record `log.audit()` and `audit()` make, with emails and IPs unmasked. `auditLog.list({ tenantId, cursor })` returns one tenant's records newest first, filtered by `action`, `outcome`, `actor` or `target`, with the next cursor and a total. `retention: '30d'` deletes expired records 1,000 per statement, at most once an hour from the drain and without holding up the request, and `auditLog.prune()` deletes them all on demand and resolves to how many it deleted.

The drain tries a failed write three times, then passes the error and the record to `onError` and returns without throwing, so the drains after it still run. Because each record has a unique `id`, a retried write never stores it twice.

`sqlAuditStore({ dialect: 'postgres' | 'sqlite', query })` keeps records in an `evlog_audit` table through any driver, and `memoryAuditStore()` keeps them in memory for tests. On Postgres the record column is `json`, so a record holding a NUL character or a lone surrogate is stored exactly as written.
