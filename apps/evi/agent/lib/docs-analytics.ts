import { z } from 'zod'
import { eviErrors } from './errors'

const host = 'www.evlog.dev'
const quickStart = '/start/quick-start'

function filters(values: Record<string, string | boolean>) {
  return Object.entries(values).map(([key, value]) => ({ type: 'event', key, operator: 'exact', value }))
}

function step(event: string, properties: Record<string, string | boolean> = {}) {
  return { kind: 'EventsNode', event, properties: filters(properties) }
}

const landing = step('$pageview', { $pathname: '/' })
const quickStartView = step('$pageview', { $pathname: quickStart })
const footer = { $pathname: quickStart, section: 'docs-next-steps' }
const funnels = {
  quickStart: [landing, step('landing_docs_clicked', { cta: true, destination: quickStart }), quickStartView, step('code_copied', { $pathname: quickStart })],
  setupPrompt: [landing, step('prompt_used', { $pathname: '/', action: 'copy' })],
  coreLinks: [step('section_viewed', { surface: 'landing', section: 'landing-core' }), step('landing_docs_clicked', { section: 'landing-core' })],
  examples: [step('landing_example_changed', { action: 'switch_view', view: 'code' }), step('landing_docs_clicked')],
  searchToCopy: [step('docs_search_opened'), step('docs_search_closed', { scope: 'docs', outcome: 'page' }), step('code_copied')],
  sidebar: [step('framework_picker_opened', { source: 'sidebar' }), step('framework_changed', { source: 'sidebar' })],
  inlineFramework: [step('framework_picker_opened', { source: 'example' }), step('framework_changed', { source: 'example' })],
  versionSwitch: [step('docs_version_picker_opened'), step('docs_version_selected', { current: false })],
  nextPage: [quickStartView, step('section_viewed', { ...footer, surface: 'docs' }), step('docs_link_clicked', { ...footer, source: 'next' })],
}

type Metric = keyof typeof funnels | 'search'
export const docsMetrics = [...Object.keys(funnels), 'search'] as Metric[]

function week(now: Date, offset: number) {
  const monday = now.getUTCDate() - (now.getUTCDay() + 6) % 7 - 7 * offset
  const day = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), monday + n)).toISOString().slice(0, 10)
  return { date_from: day(0), date_to: day(6) }
}

function queryFor(metric: Metric, dateRange: ReturnType<typeof week>) {
  // Search can reopen in one session. Each close carries the final outcome for one visit.
  if (metric === 'search') {
    return {
      kind: 'HogQLQuery',
      query: `SELECT properties.scope, properties.outcome, count() FROM events
        WHERE event = 'docs_search_closed' AND properties.$host = '${host}'
          AND properties.scope IN ('docs', 'page')
          AND toDate(timestamp) BETWEEN toDate('${dateRange.date_from}') AND toDate('${dateRange.date_to}')
        GROUP BY properties.scope, properties.outcome`,
    }
  }
  return {
    kind: 'FunnelsQuery', dateRange, series: funnels[metric], properties: filters({ $host: host }),
    funnelsFilter: {
      funnelAggregateByHogQL: 'properties.$session_id', funnelOrderType: 'ordered',
      funnelWindowInterval: 30, funnelWindowIntervalUnit: 'minute',
    },
  }
}

const count = z.number().int().nonnegative()
const outcome = z.enum(['page', 'heading', 'dismissed', 'no_results', 'pending', 'error', 'action'])
const searchRows = z.array(z.tuple([z.enum(['docs', 'page']), outcome, count]))

export async function docsAnalytics(metric: Metric, signal: AbortSignal) {
  const project = process.env.EVI_DOCS_POSTHOG_PROJECT_ID
  const key = process.env.EVI_DOCS_POSTHOG_PERSONAL_API_KEY
  if (!project || !/^\d+$/.test(project) || !key) throw eviErrors.DOCS_ANALYTICS_NOT_CONFIGURED()

  const now = new Date()
  const weeks = await Promise.all([1, 2].map(async (offset) => {
    const dateRange = week(now, offset)
    const response = await fetch(`https://eu.posthog.com/api/projects/${project}/query/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: queryFor(metric, dateRange) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    })
    const failed = () => eviErrors.DOCS_ANALYTICS_FAILED({ responseStatus: response.status })
    if (!response.ok) throw failed()
    // PostHog returns no steps when no session entered the funnel.
    const schema = metric === 'search' ? searchRows : z.tuple([]).or(z.array(z.object({ count })).length(funnels[metric].length))
    const parsed = z.object({ results: schema }).safeParse(await response.json())
    if (!parsed.success) throw failed()
    return { ...dateRange, results: parsed.data.results }
  }))
  return { host, metric, steps: metric === 'search' ? ['scope', 'outcome', 'closes'] : funnels[metric], weeks }
}
