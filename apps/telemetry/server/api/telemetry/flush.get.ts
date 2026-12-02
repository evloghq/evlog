/**
 * `GET /api/telemetry/flush` — drains buffered run events from Upstash Redis
 * into Postgres. Invoked by Vercel Cron (`vercel.json`) with `CRON_SECRET`,
 * or manually by an authenticated dashboard session.
 */
export default defineEventHandler(async (event): Promise<FlushResult> => {
  const log = useLogger(event)
  const cronSecret = process.env.CRON_SECRET

  if (cronSecret) {
    const authorized = isAuthorizedCronRequest(getHeader(event, 'authorization'), cronSecret)
    if (!authorized) {
      const session = isAuthEnabled() ? await getUserSession(event) : null
      if (!session?.user) {
        throw telemetryErrors.FLUSH_UNAUTHORIZED()
      }
    }
  } else {
    await requireDashboardSession(event)
  }

  const result = await flushIngestBuffer()
  log.set({ flush: result })
  return result
})
