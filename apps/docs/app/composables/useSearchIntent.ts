// Importing useSearch from the shell would also preload the SQLite worker.
export function useSearchIntent() {
  return useState('docs-search-intent', () => false)
}

// Both app.vue and error.vue need the shortcut before the lazy palette takes over.
export function useSearchShortcut() {
  const { open } = useContentSearch()
  return defineShortcuts({
    meta_k: { usingInput: true, handler: () => open.value = !open.value },
  })
}
