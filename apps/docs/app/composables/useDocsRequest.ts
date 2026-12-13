import type { TimingPhase } from '~/utils/pageHeader'

export interface DocsRequest {
  path: string
  status?: number
  ms: number
  phases: TimingPhase[]
}

/** The request that brought the reader to the current page, as the page header prints it. */
export function useDocsRequest() {
  return useState<DocsRequest | undefined>('docs-request', () => undefined)
}

/** Set before the next page is created so its header can distinguish NAV from the initial GET. */
export function useDocsNavigated() {
  return useState('docs-navigated', () => false)
}
