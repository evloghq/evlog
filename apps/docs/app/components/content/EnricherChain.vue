<script setup lang="ts">
import { enrichHeaders, headerEnrichers, headerExamples } from '../../utils/headersDemo'
import DocsCopyButton from '../docs/DocsCopyButton.vue'
import DocsFigure from '../docs/DocsFigure.vue'

type Header = keyof typeof headerExamples.Desktop
const group = useId()
const header = ref<Header>('x-vercel-ip-country')
const headers = reactive({ ...headerExamples.Desktop })
const saved = reactive({ ...headers })
const disabled = reactive(new Set<Header>())
const enricher = computed(() => headerEnrichers.find(item => item.header === header.value)!)
const input = computed({
  get: () => headers[header.value],
  set(value: string) {
    const key = header.value
    if (!value) saved[key] = headers[key]
    headers[key] = value
  },
})
const action = computed(() => input.value ? 'Remove' : saved[header.value] ? 'Restore' : 'Add')
const preview = computed(() => enrichHeaders(headers, disabled))
const json = computed(() => JSON.stringify(preview.value.event, null, 2))
const view = ref('Event fields')
const viewer = useTemplateRef<HTMLElement>('viewer')
const field = computed(() => preview.value.fields[header.value])
const property = computed(() => {
  const path = field.value.key.split('.')
  // traceId appears both at the root and inside traceContext.
  return `${'  '.repeat(path.length)}"${path.at(-1)}":`
})

watch([viewer, json], () => {
  const pre = viewer.value
  if (!pre) return
  const line = pre.querySelector<HTMLElement>('[data-current]')
  if (line) pre.scrollTop = line.offsetTop - 40
}, { flush: 'post' })

function missing(key: Header) {
  if (disabled.has(key)) return 'Off'
  if (!headers[key]) return 'No header'
  return key === 'traceparent' ? 'Raw only' : 'Invalid size'
}

function loadExample(example: typeof headers) {
  Object.assign(headers, example)
  Object.assign(saved, example)
}
</script>

<template>
  <DocsFigure
    data-section="enricher-chain"
    class="@container text-[12.5px] text-muted"
    caption="Select an event field to edit its header. Switch off the enricher to see what the same request logs without it."
    still
  >
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) pr-2 pl-4">
      <span class="@max-[25rem]:hidden"><code class="text-default">{{ preview.event.method }} {{ preview.event.path }}</code> <span class="ml-1 font-mono text-(--d-out-ok)">{{ preview.event.status }}</span></span>
      <div class="flex @max-[25rem]:-ml-2" role="group" aria-label="Example request">
        <button
          v-for="(example, name) in headerExamples"
          :key="name"
          type="button"
          :aria-pressed="headerEnrichers.every(({ header }) => headers[header] === example[header])"
          class="h-7 rounded-(--d-r-md) px-2 hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted motion-safe:transition-colors @sm:px-3"
          @click="loadExample(example)"
        >
          {{ name }}
        </button>
      </div>
    </div>

    <div class="inspector grid">
      <div class="min-w-0 px-4 pt-2 pb-3">
        <div class="flex h-7 items-center justify-between">
          <span class="text-default">Request header</span>
          <button
            type="button"
            class="-mr-2 inline-flex h-7 items-center gap-1 rounded-(--d-r-md) px-2 hover:bg-(--d-raised-strong) hover:text-highlighted"
            :aria-label="`${action} ${header} header`"
            @click="input = input ? '' : saved[header] || headerExamples.Desktop[header]"
          >
            <UIcon :name="input ? 'i-lucide-minus' : 'i-lucide-plus'" class="size-3.5" />
            {{ action }}
          </button>
        </div>
        <label class="mt-1 block font-mono text-xs/5">
          {{ header }}
          <input
            v-model="input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            maxlength="512"
            placeholder="No header"
            :title="input"
            class="ph-no-capture mt-1 block h-8 w-full truncate rounded-(--d-r-md) bg-(--ui-bg) px-2 text-highlighted ring-1 ring-(--d-line-strong) ring-inset placeholder:text-muted hover:ring-(--d-rail) focus:text-clip"
          >
        </label>
        <label class="mt-2 flex h-8 cursor-pointer items-center gap-2 font-mono text-xs hover:text-highlighted has-checked:text-default">
          <input
            type="checkbox"
            role="switch"
            class="sr-only"
            :checked="!disabled.has(header)"
            @change="disabled.has(header) ? disabled.delete(header) : disabled.add(header)"
          >
          <span class="switch" aria-hidden="true" />
          {{ enricher.name }}()
        </label>
      </div>

      <div class="event min-w-0 bg-(--ui-bg) p-2">
        <div class="flex h-7 items-center gap-1">
          <button
            v-for="label in ['Event fields', 'JSON']"
            :key="label"
            type="button"
            class="h-7 rounded-(--d-r-md) px-2 hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted"
            :aria-pressed="view === label"
            @click="view = label"
          >
            {{ label }}
          </button>
          <DocsCopyButton :key="json" :source="() => json" label="Copy JSON" compact class="ml-auto" />
        </div>
        <pre v-if="view === 'JSON'" ref="viewer" tabindex="0" aria-label="Checkout event" class="d-scroll relative mt-1 h-32 px-2 font-mono text-xs/5 whitespace-pre-wrap wrap-anywhere"><span
          v-for="(line, i) in json.split('\n')"
          :key="i"
          class="block data-current:text-highlighted"
          :data-current="line.startsWith(property) || undefined"
        >{{ line }}</span></pre>
        <div v-else class="mt-1" role="radiogroup" aria-label="Event field to trace">
          <label
            v-for="({ key, value }, source) in preview.fields"
            :key="source"
            class="field flex h-8 cursor-pointer items-center gap-2 px-2 font-mono text-xs text-muted hover:text-highlighted has-checked:text-highlighted"
          >
            <input
              v-model="header"
              class="sr-only"
              type="radio"
              :name="group"
              :value="source"
              :aria-label="key"
            >
            <span aria-hidden="true" :class="value === undefined ? 'text-dimmed' : 'text-(--d-out-ok)'">{{ value === undefined ? '−' : '+' }}</span>
            <span class="shrink-0" :class="{ 'text-dimmed line-through': value === undefined }">{{ key }}</span>
            <span v-if="value === undefined" class="ml-auto font-sans text-dimmed">{{ missing(source) }}</span>
            <span v-else class="ml-auto truncate text-default" :title="String(value)">{{ JSON.stringify(value) }}</span>
          </label>
        </div>
        <output class="sr-only">{{ field.key }}: {{ field.value ?? missing(header) }}</output>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.event { border-top: 1px solid var(--d-line); }
.field:has(:checked) { background: var(--d-raised-strong); }
.field:has(:focus-visible), label:has(:focus-visible) .switch {
  outline: 2px solid var(--d-signal-text);
}
.switch {
  width: 26px;
  height: 16px;
  border-radius: 16px;
  background: var(--ui-text-highlighted);
  padding: 3px;
}
.switch::before {
  content: '';
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--ui-bg);
  transform: translateX(10px);
}
:not(:checked) + .switch { background: var(--d-rail); }
:not(:checked) + .switch::before { transform: none; }
@container (width >= 38rem) {
  .inspector { grid-template-columns: 43% 57%; }
  .event { border: 0; border-left: 1px solid var(--d-line); }
}
@container (width < 21rem) {
  .field { padding-inline: 4px; gap: 4px; font-size: 11px; }
}
@media (prefers-reduced-motion: no-preference) {
  .switch, .switch::before, .field { transition: background-color 150ms, transform 180ms var(--d-ease); }
}
</style>
