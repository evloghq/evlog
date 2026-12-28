<script setup lang="ts">
type Kind = 'silent' | 'loose' | 'named'
interface Shown { kinds: Kind[], out: [string, string?][], note: string }
interface Route { name: string, setups: [Shown, Shown, Shown] }

const silent: Kind[] = ['silent', 'silent', 'silent']
const loose: Kind[] = ['loose', 'loose', 'loose']
const named: Kind[] = ['named', 'named', 'named']

const nothing = (note: string): Shown => ({ kinds: silent, out: [], note })
const visit = (path: string): Shown => ({
  kinds: named,
  out: [['action', 'visit'], ['method', 'GET'], ['path', path], ['service', 'shop']],
  note: 'The proxy runs before the cache, so it sees this visit. It cannot know the status or the duration.',
})

/** Next.js 16.5.3, `next start`, three requests per route. evlog 2.41.0. */
const routes: Route[] = [
  { name: 'Static page', setups: [nothing('It was rendered during the build. No code runs for a visit.'), nothing('evlog wraps handlers, and a cached page runs none.'), visit('/static')] },
  {
    name: 'Page with revalidate', setups: [
      { kinds: ['loose', 'silent', 'silent'], out: [['LINE isr page']], note: 'One line for three visits. The other two got the cached copy.' },
      { kinds: ['loose', 'silent', 'silent'], out: [['LINE isr page']], note: 'Still your console.log, still only when the page is rendered again.' },
      visit('/isr'),
    ],
  },
  { name: 'Client component page', setups: [nothing('Prerendered too. In the browser, the line goes to the visitor’s console.'), nothing('Browser logs need their own route to your server.'), visit('/client')] },
  {
    name: 'Dynamic page', setups: [
      { kinds: loose, out: [['LINE dynamic page']], note: 'Your console.log, with no path, status or duration.' },
      { kinds: loose, out: [['LINE dynamic page']], note: 'A page that works does not go through withEvlog, so this is still your console.log.' },
      visit('/dynamic'),
    ],
  },
  {
    name: 'API route', setups: [
      nothing('No console.log in the handler, so no trace of the call.'),
      { kinds: named, out: [['method', 'GET'], ['path', '/api/order'], ['status', '200'], ['durationMs', '1']], note: 'The handler logs nothing itself. Wrapping it is enough.' },
      { kinds: named, out: [['method', 'GET'], ['path', '/api/order'], ['status', '200'], ['durationMs', '1']], note: 'The visit line and this event share one requestId.' },
    ],
  },
  {
    name: 'API route with console.log', setups: [
      { kinds: loose, out: [['LINE route handler']], note: 'It ran. For whom, how long and with what result is anyone’s guess.' },
      { kinds: named, out: [['method', 'POST'], ['path', '/api/order'], ['status', '200'], ['durationMs', '1']], note: 'The console.log is gone, and the event says more.' },
      { kinds: named, out: [['method', 'POST'], ['path', '/api/order'], ['status', '200'], ['durationMs', '1']], note: 'The visit line and this event share one requestId.' },
    ],
  },
  { name: 'Static API route', setups: [nothing('Built once and served as a file.'), nothing('Built once and served as a file.'), visit('/api/cached')] },
  {
    name: 'API route that throws', setups: [
      { kinds: loose, out: [['⨯ Error: payment failed'], ['  at /tmp/x3/.next/server/…js:1:83']], note: 'A stack trace. It does not say which address was called.' },
      { kinds: named, out: [['method', 'POST'], ['path', '/api/fail'], ['order', 'id=ord_889'], ['error', '"payment failed"']], note: 'The error, the address, and the order the handler had set before it threw.' },
      { kinds: named, out: [['method', 'POST'], ['path', '/api/fail'], ['order', 'id=ord_889'], ['error', '"payment failed"']], note: 'The visit line and this event share one requestId.' },
    ],
  },
  {
    name: 'Page that throws', setups: [
      { kinds: loose, out: [['⨯ Error: render failed'], ['  digest: \'1928280768\'']], note: 'A stack trace and a digest. No address.' },
      { kinds: named, out: [['method', 'GET'], ['path', '/broken'], ['routeType', 'render'], ['message', '"render failed"']], note: 'Pages are not wrapped. This one comes from instrumentation.ts.' },
      { kinds: named, out: [['method', 'GET'], ['path', '/broken'], ['routeType', 'render'], ['message', '"render failed"']], note: 'Pages are not wrapped. This one comes from instrumentation.ts.' },
    ],
  },
  { name: 'Address that does not exist', setups: [nothing('A 404 is not an error for Next.js.'), nothing('No handler ran, and nothing threw.'), visit('/nope')] },
]

const setup = ref(0)
const picked = ref(7)
const shown = computed(() => routes[picked.value]!.setups[setup.value]!)
const count = (kind: Kind) => routes.flatMap(route => route.setups[setup.value]!.kinds).filter(k => k === kind).length
</script>

<template>
  <DocsFigure
    data-section="request-coverage"
    caption="Three requests to each of ten routes, on a production build. Choose a setup, then a route to see what it printed."
    still
  >
    <div class="flex flex-wrap items-center gap-x-6 gap-y-4 border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="setup" :options="['Next.js alone', 'With evlog', 'evlog + proxy']" label="Setup" />
      <p class="text-[13.5px]/5 text-muted sm:ml-auto" aria-live="polite">
        <span class="text-[22px]/6 tracking-tight text-highlighted tabular-nums">{{ count('named') }}</span> of 30 requests can be identified
      </p>
    </div>

    <div class="grid sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div class="border-b border-(--d-line) p-2 sm:border-r sm:border-b-0 sm:p-3">
        <button
          v-for="(route, i) in routes"
          :key="route.name"
          type="button"
          class="flex min-h-9 w-full items-center gap-4 px-2 text-left text-[13.5px]/5 transition-colors duration-150"
          :class="picked === i ? 'bg-(--d-raised-strong) text-highlighted' : 'text-muted hover:text-highlighted'"
          :aria-pressed="picked === i"
          @click="picked = i"
        >
          <span class="min-w-0 flex-1">{{ route.name }}</span>
          <span class="flex shrink-0 gap-1.5" aria-hidden="true">
            <span v-for="(kind, n) in route.setups[setup]!.kinds" :key="n" class="cell" :data-kind="kind" :style="{ transitionDelay: `${i * 22 + n * 14}ms` }" />
          </span>
        </button>
      </div>

      <div class="flex min-h-[15.5rem] flex-col p-4 sm:p-5">
        <p class="text-[13px] text-dimmed">
          In the logs
        </p>
        <div class="mt-3 font-mono text-[12.5px]/6">
          <p v-if="!shown.out.length" class="text-dimmed">
            Nothing.
          </p>
          <p v-for="[key, value] in shown.out" :key class="break-words whitespace-pre-wrap">
            <template v-if="value">
              <span class="text-(--d-out-key)">{{ key }}</span> <span class="text-default">{{ value }}</span>
            </template>
            <span v-else class="text-muted">{{ key }}</span>
          </p>
        </div>
        <p class="mt-auto pt-5 text-[13.5px]/5 text-pretty text-muted">
          {{ shown.note }}
        </p>
      </div>
    </div>

    <ul class="flex flex-col gap-x-6 gap-y-2 sm:flex-row border-t border-(--d-line) px-4 py-3 text-[13px]/5 text-dimmed sm:px-5">
      <li class="flex items-center gap-2">
        <span class="cell" data-kind="silent" /> No line, {{ count('silent') }}
      </li>
      <li class="flex items-center gap-2">
        <span class="cell" data-kind="loose" /> A line without an address, {{ count('loose') }}
      </li>
      <li class="flex items-center gap-2">
        <span class="cell" data-kind="named" /> Method and path, {{ count('named') }}
      </li>
    </ul>
  </DocsFigure>
</template>

<style scoped>
.cell {
  width: 22px;
  height: 8px;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px var(--d-rail);
  transition: background-color 260ms, box-shadow 260ms;
}

.cell[data-kind='loose'] { background: #6b6c74; box-shadow: none; }
.cell[data-kind='named'] { background: #eef2ff; box-shadow: 0 0 10px rgb(107 140 255 / .55); }

@media (prefers-reduced-motion: reduce) {
  .cell { transition: none; }
}
</style>
