<script setup lang="ts">
const content = useDocsContent()
const name = useId()
const { steps } = eventScenarios.checkout!
const client = ref(false)
const copyJson = () => JSON.stringify(client.value ? checkoutResponse : steps.at(-1)!.event, null, 2)
const lines = prettyLines(steps, steps.length - 1).map(line => ({
  ...line,
  origin: steps.find(step => step.event && Object.hasOwn(step.event, line.field))?.id,
}))

const calls = [
  { id: 'error', label: 'createError()', link: 'Throw the error', to: '/start/quick-start#_2-throw-an-error-that-explains-itself' },
  { id: 'request', label: 'evlog()', link: 'Set up the middleware', to: '/start/installation#_3-wire-your-framework' },
  { id: 'context', label: 'log.set()', link: 'Add context', to: '/start/quick-start#_1-add-context-where-you-have-it' },
].map((call) => {
  const start = lines.findIndex(line => line.origin === call.id)
  const count = lines.filter(line => line.origin === call.id).length
  return { ...call, start, count }
})

// Each wire ends at the middle of its call, in the same 24-unit grid as the terminal rows.
const trace = lines.map((line, i) => {
  const call = calls.find(item => item.id === line.origin)
  if (!call) return { ...line, wire: undefined }
  const y = (call.start + (call.count - 1) / 2 - i) * 24
  return { ...line, wire: `M240 ${y} H232 C194 ${y} 206 0 158 0 H0` }
})

const active = ref(calls[0]!.id)
const over = ref<string>()
</script>

<template>
  <DocsFigure class="@container" data-section="event-anatomy" still>
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) px-2 text-[12.5px]">
      <div role="group" aria-label="Checkout view" class="relative grid grid-cols-2 items-center">
        <span class="absolute h-7 w-1/2 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--d-ease)" :class="{ 'translate-x-full': client }" />
        <button
          v-for="(label, i) in ['Server log', 'Client']"
          :key="label"
          type="button"
          class="relative inline-flex h-8 items-center justify-center gap-2 rounded-(--d-r-md) px-2 text-dimmed transition-colors hover:text-default aria-pressed:text-highlighted"
          :aria-pressed="client === Boolean(i)"
          @click="client = Boolean(i)"
        >
          <UIcon :name="i ? 'i-lucide-monitor' : 'i-lucide-terminal'" class="size-3.5" />
          {{ label }}
        </button>
      </div>
      <DocsCopyButton :key="Number(client)" label="Copy JSON" :source="copyJson" compact />
    </div>
    <div class="d-stack">
      <div class="trace d-xfade font-mono" :data-on="!client" :inert="client" @pointerleave="over = undefined">
        <pre aria-label="Checkout event" class="min-w-0"><component
        :is="line.wire ? 'label' : 'span'"
        v-for="line in trace"
        :key="line.key"
        :for="line.wire ? `${name}-${line.origin}` : undefined"
        class="trace-line"
        :data-lit="line.origin === active || undefined"
        :data-peek="over && line.origin === over || undefined"
        @pointerenter="over = $event.pointerType === 'mouse' ? line.origin : undefined"
      ><DocsEventText :spans="line.spans" /><svg
        v-if="line.wire"
        class="trace-wire"
        aria-hidden="true"
        viewBox="0 -12 240 24"
        preserveAspectRatio="none"
        fill="none"
      >
        <path :d="line.wire" stroke="currentColor" vector-effect="non-scaling-stroke" />
        <path :d="line.wire" pathLength="1" class="trace-pulse" />
      </svg></component></pre>

        <div class="trace-calls" role="radiogroup" aria-label="Where the fields come from">
          <label
            v-for="call in calls"
            :key="call.id"
            :style="{ gridRow: `${call.start + 1} / span ${call.count}` }"
            class="trace-call"
            :data-lit="call.id === active || undefined"
            :data-peek="call.id === over || undefined"
            @pointerenter="over = $event.pointerType === 'mouse' ? call.id : undefined"
          >
            <input
              :id="`${name}-${call.id}`"
              v-model="active"
              class="sr-only"
              type="radio"
              :aria-label="call.label"
              :name
              :value="call.id"
              @keydown="over = undefined"
            >
            {{ call.label }}
          </label>
        </div>
      </div>
      <DocsCheckoutResponse class="d-xfade" :data-on="client" :inert="!client" />
    </div>

    <div class="d-stack border-t border-(--d-line) px-4 py-3.5 text-[13.5px]/[1.6] sm:px-5" aria-live="polite">
      <p class="d-xfade text-pretty text-muted" :data-on="client" :inert="!client">
        The <NuxtLink :to="prefixLink('/integrations/hono#when-a-handler-throws', content.routeBase)" class="text-highlighted hover:text-(--d-signal-text)">
          Hono error handler
        </NuxtLink> sends three fields with the 402. The stack trace, user ID and cart stay in the server log.
      </p>
      <p
        v-for="call in calls"
        :key="call.id"
        class="d-xfade text-pretty text-muted [&_code]:text-[12.5px] [&_code]:text-default"
        :data-on="!client && active === call.id"
        :inert="client || active !== call.id"
      >
        <template v-if="call.id === 'error'">
          The issuer declined the card. <code>why</code> records the reason and <code>fix</code> suggests another payment method.
        </template>
        <template v-else-if="call.id === 'request'">
          The middleware records the request ID, route, status and duration even if your handler never logs anything.
        </template>
        <template v-else>
          The charge failed, but <code>user.id</code> still tells you whose cart it was. <code>cart.items</code> gives you the count: 3.
        </template>
        <NuxtLink :to="prefixLink(call.to, content.routeBase)" class="group/code ml-1 inline-flex items-center gap-1 whitespace-nowrap text-highlighted hover:text-(--d-signal-text)">
          {{ call.link }}
          <svg viewBox="0 0 12 12" class="size-3 transition-transform duration-200 ease-(--d-ease) motion-safe:group-hover/code:translate-x-0.5" fill="none" aria-hidden="true">
            <path d="M1.5 6H10m-3.5-3.5L10 6 6.5 9.5" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </NuxtLink>
      </p>
    </div>
  </DocsFigure>
</template>

<style scoped>
.trace {
  display: grid;
  align-self: center;
  grid-template-columns: minmax(0, 1fr) auto;
  padding: 20px 20px 20px 0;
  font-size: 12.5px;
  line-height: 24px;
}

.trace-line {
  position: relative;
  display: flex;
  align-items: center;
  padding-left: 20px;
}

label.trace-line {
  cursor: pointer;
}

label.trace-line::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, currentColor, transparent);
  color: var(--ui-text-dimmed);
  opacity: 0;
  transition: opacity 180ms ease, color 180ms ease;
}

.trace-line[data-peek] {
  --event-rail: var(--ui-text-muted);
}

.trace-line[data-peek]::before {
  opacity: 0.08;
}

.trace-line[data-lit] {
  --event-rail: var(--d-signal-text);
}

.trace-line[data-lit]::before {
  color: var(--d-signal);
  opacity: 0.11;
}

.trace-wire {
  flex: 1;
  min-width: 0;
  height: 24px;
  margin-left: 10px;
  overflow: visible;
  pointer-events: none;
  color: var(--d-line-strong);
  transition: color 180ms ease;
}

[data-peek] .trace-wire {
  color: var(--ui-text-dimmed);
}

[data-lit] .trace-wire {
  color: color-mix(in srgb, var(--d-signal-bright) 58%, transparent);
}

.trace-pulse {
  stroke: color-mix(in srgb, var(--d-signal-text), white 40%);
  stroke-dasharray: 0.14 1;
  stroke-linecap: round;
  opacity: 0;
}

.trace-calls {
  display: grid;
  grid-auto-rows: 24px;
  align-items: center;
}

.trace-call {
  position: relative;
  padding: 0 10px;
  border-radius: var(--d-r-md);
  cursor: pointer;
  color: var(--ui-text-muted);
  transition: color 160ms, background-color 160ms;
}

.trace-call::before {
  content: '';
  position: absolute;
  top: calc(50% - 2px);
  left: -2px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--ui-text-dimmed);
  transition: background-color 160ms, box-shadow 200ms;
}

.trace-call[data-lit]::before {
  background: var(--d-signal-text);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--d-signal-bright) 18%, transparent);
}

.trace-call[data-peek] {
  color: var(--ui-text-highlighted);
}

.trace-call[data-lit] {
  color: var(--ui-text-highlighted);
  background: color-mix(in srgb, var(--d-signal) 13%, transparent);
}

.trace-call:has(:focus-visible) {
  outline: 2px solid var(--d-signal-bright);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
  [data-lit] .trace-pulse {
    animation: trace-signal 520ms cubic-bezier(0.33, 0, 0.24, 1);
  }
}

@media (prefers-reduced-motion: reduce) {
  label.trace-line::before, .trace-call, .trace-call::before, .trace-wire {
    transition: none;
  }
}

@keyframes trace-signal {
  from { stroke-dashoffset: 0.14; }
  18%, 62% { opacity: 1; }
  to { stroke-dashoffset: -1; }
}

@container (width < 41rem) {
  .trace {
    display: block;
    padding: 16px 0 10px;
    font-size: 12px;
    line-height: 21px;
  }

  .trace-line {
    padding-inline: 14px;
  }

  .trace-line[data-lit] {
    box-shadow: inset 2px 0 var(--d-signal-bright);
  }

  .trace-calls {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    margin: 12px 8px 0;
  }

  .trace-call {
    padding: 6px;
  }

  .trace-wire, .trace-call::before {
    display: none;
  }
}
</style>
