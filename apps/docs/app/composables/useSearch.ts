import type { SearchOptions, SearchResult } from 'comark-content'

type SearchStatus = 'idle' | 'loading' | 'ready' | 'error'

export function useSearch() {
  const content = useDocsContent()
  const { open } = useContentSearch()
  const intent = useSearchIntent()
  const status = ref<SearchStatus>('idle')
  const base = computed(() => content.value.apiBase)

  // Warm the SQLite FTS worker on first search intent (hover, focus, or idle warmup)
  // so opening Cmd+K doesn't wait for /head + snapshot hydration before results arrive.
  watch([open, intent, base], async ([visible, interested, apiBase], [, , previousBase]) => {
    if (apiBase !== previousBase) status.value = 'idle'
    if ((!visible && !interested) || status.value === 'loading' || status.value === 'ready') return
    const isPreview = content.value.mode !== 'prod'
    status.value = 'loading'
    try {
      const { sha } = await $fetch<{ sha: string | null }>(`${apiBase}/head`)
      if (base.value !== apiBase) return
      if (!sha && (isPreview || !import.meta.dev)) throw new Error('Missing content commit')
      await warmupSearch({
        apiBase: isPreview || !sha ? apiBase : `${apiBase}/blob/${sha}`,
        sha,
        isPreview,
        origin: location.origin,
        debug: new URLSearchParams(location.search).get('debug') === 'search',
      })
      if (base.value === apiBase) status.value = 'ready'
    } catch (error) {
      if (base.value !== apiBase) return
      status.value = 'error'
      console.error('[search] could not load the search database', error)
    }
  }, { immediate: true })

  async function search(query: string, opts?: SearchOptions): Promise<SearchResult[]> {
    // UContentSearch repeats the current query when searchStatus becomes ready.
    if (status.value !== 'ready') return []
    return prefixSearchResults(await searchContent(query, opts), content.value.routeBase)
  }

  return {
    search,
    status: readonly(status),
  }
}
