// Importing useSearch from the shell would also preload the SQLite worker.
export function useSearchIntent() {
  return useState('docs-search-intent', () => false)
}
