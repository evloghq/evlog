import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import schedule from '../schedules/docs-analytics'
import { docsAnalytics, docsHogQL } from './docs-analytics'

const dispatch = vi.hoisted(() => vi.fn())
vi.mock('../channels/slack', () => ({ default: {} }))
vi.mock('./schedule', () => ({ maintainerRun: () => dispatch }))

const request = vi.fn<typeof fetch>()
const { signal } = new AbortController()

beforeEach(() => {
  vi.stubEnv('EVI_DOCS_POSTHOG_PROJECT_ID', '123')
  vi.stubEnv('EVI_DOCS_POSTHOG_PERSONAL_API_KEY', 'test-only')
  vi.stubGlobal('fetch', request.mockReset())
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-04T09:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('compares complete weeks across New Year and returns only aggregate steps', async () => {
  request.mockImplementation(() => Promise.resolve(Response.json({
    results: [180, 52, 49, 13].map(count => ({ count, people: ['private'], name: 'private' })),
    query: 'private',
  })))
  const report = await docsAnalytics('quickStart', signal)
  const results = [{ count: 180 }, { count: 52 }, { count: 49 }, { count: 13 }]
  expect(report.weeks).toEqual([
    { date_from: '2026-12-28', date_to: '2027-01-03', results },
    { date_from: '2026-12-21', date_to: '2026-12-27', results },
  ])
  expect(request).toHaveBeenCalledTimes(2)
  for (const [i, [url, init]] of request.mock.calls.entries()) {
    expect(url).toBe('https://eu.posthog.com/api/projects/123/query/')
    expect(JSON.parse(String(init?.body)).query).toMatchObject({
      kind: 'FunnelsQuery',
      dateRange: { date_from: report.weeks[i].date_from, date_to: report.weeks[i].date_to },
      properties: [{ key: '$host', value: 'www.evlog.dev' }, { type: 'hogql', key: 'coalesce(properties.$raw_user_agent, \'\') NOT ILIKE \'%evlogai%\'' }],
      funnelsFilter: { funnelAggregateByHogQL: 'properties.$session_id', funnelOrderType: 'ordered', funnelWindowInterval: 30, funnelWindowIntervalUnit: 'minute' },
      series: [
        { event: '$pageview', properties: [{ key: '$pathname', value: '/' }] },
        { event: 'landing_docs_clicked', properties: [{ key: 'cta', value: true }, { key: 'destination', value: '/start/quick-start' }] },
        { event: '$pageview', properties: [{ key: '$pathname', value: '/start/quick-start' }] },
        { event: 'code_copied', properties: [{ key: '$pathname', value: '/start/quick-start' }] },
      ],
    })
  }
})

it('keeps an empty funnel week distinct from a week with entries but no conversions', async () => {
  request.mockResolvedValueOnce(Response.json({ results: [] }))
    .mockResolvedValueOnce(Response.json({ results: [{ count: 8 }, { count: 0 }] }))
  const report = await docsAnalytics('sidebar', signal)
  expect(report.weeks.map(week => week.results)).toEqual([[], [{ count: 8 }, { count: 0 }]])
})

it('keeps search closes separate by scope and rejects unexpected labels', async () => {
  const results = [['docs', 'page', 7], ['docs', 'pending', 2], ['page', 'heading', 3]]
  request.mockImplementation(() => Promise.resolve(Response.json({ results })))
  const report = await docsAnalytics('search', signal)
  expect(report.weeks[0].results).toEqual(results)
  const { query } = JSON.parse(String(request.mock.calls[0][1]?.body))
  expect(query.query).toContain('event = \'docs_search_closed\' AND properties.$host = \'www.evlog.dev\' AND coalesce(properties.$raw_user_agent, \'\') NOT ILIKE \'%evlogai%\'')
  expect(query.query).toContain('GROUP BY properties.scope, properties.outcome')
  results.push(['docs', 'private', 1])
  await expect(docsAnalytics('search', signal)).rejects.toMatchObject({ code: 'evi.DOCS_ANALYTICS_FAILED' })
})

it('never uses the ingestion token or interprets failed queries as zero conversions', async () => {
  vi.stubEnv('POSTHOG_API_KEY', 'ingestion')
  vi.stubEnv('EVI_DOCS_POSTHOG_PERSONAL_API_KEY', '')
  await expect(docsAnalytics('nextPage', signal)).rejects.toMatchObject({ code: 'evi.DOCS_ANALYTICS_NOT_CONFIGURED' })
  expect(request).not.toHaveBeenCalled()
  vi.stubEnv('EVI_DOCS_POSTHOG_PERSONAL_API_KEY', 'test-only')
  request.mockResolvedValue(new Response('private', { status: 403 }))
  await expect(docsAnalytics('nextPage', signal)).rejects.toThrow('PostHog did not return the requested docs counts (HTTP 403).')
  request.mockImplementation(() => Promise.resolve(Response.json({ results: [{ count: 0 }] })))
  await expect(docsAnalytics('nextPage', signal)).rejects.toMatchObject({ code: 'evi.DOCS_ANALYTICS_FAILED' })
})

it('runs a HogQL query, hands back PostHog\'s reason for a rejected one, and fails loudly otherwise', async () => {
  request.mockResolvedValueOnce(Response.json({ columns: ['day', 'count()'], results: [['2026-12-16', 0], ['2026-12-17', 4]], hasMore: false, query: 'private' }))
  await expect(docsHogQL('SELECT 1', signal)).resolves.toEqual({ columns: ['day', 'count()'], rows: [['2026-12-16', 0], ['2026-12-17', 4]], hasMore: false })
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ query: { kind: 'HogQLQuery', query: 'SELECT 1' } })
  request.mockResolvedValueOnce(Response.json({ results: [[1]], columns: null, hasMore: null }))
  await expect(docsHogQL('SELECT 1', signal)).resolves.toEqual({ columns: [], rows: [[1]], hasMore: false })
  request.mockResolvedValueOnce(Response.json({ type: 'validation_error', detail: 'Unable to resolve field: cta' }, { status: 400 }))
  await expect(docsHogQL('SELECT cta FROM events', signal)).resolves.toEqual({ rejected: 'Unable to resolve field: cta' })
  request.mockResolvedValueOnce(new Response('private', { status: 500 }))
  await expect(docsHogQL('SELECT 1', signal)).rejects.toMatchObject({ code: 'evi.DOCS_ANALYTICS_FAILED' })
})

it('only dispatches the Monday review on an opted-in production deployment', () => {
  const args = {} as Parameters<NonNullable<typeof schedule.run>>[0]
  vi.stubEnv('EVE_RUN_MODE', undefined)
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('EVI_DOCS_REVIEW_ENABLED', undefined)
  schedule.run!(args)
  vi.stubEnv('VERCEL_ENV', 'preview')
  vi.stubEnv('EVI_DOCS_REVIEW_ENABLED', '1')
  schedule.run!(args)
  expect(dispatch).not.toHaveBeenCalled()
  vi.stubEnv('VERCEL_ENV', 'production')
  schedule.run!(args)
  expect(dispatch).toHaveBeenCalledOnce()
})
