import { START_LOCATION } from 'vue-router'

// Times every page the reader opens: the document request on first load, the route change after that.
export default defineNuxtPlugin((nuxtApp) => {
  const request = useDocsRequest()
  const navigated = useDocsNavigated()
  const router = useRouter()
  const clock = createRequestClock()
  let documentPage = true

  router.beforeEach((to, from) => {
    if (from === START_LOCATION || to.path === from.path) return
    // On Back and Forward the browser has already moved. The full document must
    // exist when the router restores its saved scroll position.
    to.meta.restoringScroll = router.options.history.location === to.fullPath
    clock.start(to.path, performance.now())
    navigated.value = true
  })

  router.afterEach((to, from, failure) => {
    if (!failure && to.path !== from.path) clock.resolve(to.path, performance.now())
  })

  nuxtApp.hook('page:finish', () => {
    const { path } = router.currentRoute.value
    const timed = clock.finish(path, performance.now())
    if (timed) {
      request.value = timed
    } else if (documentPage && !clock.navigating) {
      const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
      if (entry) request.value = { path, status: entry.responseStatus, ms: entry.responseEnd, phases: documentPhases(entry) }
    }
    documentPage = false
  })
})
