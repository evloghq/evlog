<script setup lang="ts">
import { enrichHeaders, headerExamples } from '../../utils/headersDemo'

const choices = [
  { label: 'Country', header: 'x-vercel-ip-country' },
  { label: 'Device', header: 'user-agent' },
  { label: 'Bytes', header: 'content-length' },
  { label: 'Trace ID', header: 'traceparent' },
] as const
const group = useId()
const selected = ref(0)
const header = computed(() => choices[selected.value]!.header)
const headers = reactive({ ...headerExamples.Desktop })
const saved = reactive({ ...headers })
const input = computed({
  get: () => headers[header.value],
  set(value: string) {
    const key = header.value
    if (!value) saved[key] = headers[key]
    headers[key] = value
  },
})
const action = computed(() => input.value ? 'Remove' : saved[header.value] ? 'Restore' : 'Add')
const preview = computed(() => enrichHeaders(headers))
const field = computed(() => preview.value.fields[header.value])
const result = computed(() => {
  const { value } = field.value
  if (value !== undefined) return JSON.stringify(value)
  if (!input.value) return 'Not added'
  return header.value === 'traceparent' ? 'No ID: raw header only' : 'Not added: invalid size'
})
const json = computed(() => JSON.stringify(preview.value.event, null, 2))

function loadExample(example: typeof headers) {
  Object.assign(headers, example)
  Object.assign(saved, example)
}
</script>

<template>
  <DocsFigure
    data-section="enricher-chain"
    class="@container text-[12.5px] text-muted"
    caption="Choose a field to trace it back to its request header. Copy JSON includes the full event from all four enrichers."
    still
  >
    <div class="flex h-11 items-center justify-between gap-1 border-b border-(--d-line) px-2">
      <div role="radiogroup" aria-label="Event field to trace" class="relative grid grid-cols-4 @max-xs:flex-1">
        <span
          aria-hidden="true"
          class="absolute inset-y-0 w-1/4 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--d-ease)"
          :style="{ transform: `translateX(${selected * 100}%)` }"
        />
        <label
          v-for="(choice, i) in choices"
          :key="choice.header"
          class="choice relative flex h-7 cursor-pointer items-center justify-center rounded-(--d-r-md) whitespace-nowrap hover:text-highlighted has-checked:text-highlighted motion-safe:transition-colors @min-xs:px-2 @sm:px-3"
        >
          <input v-model="selected" class="sr-only" type="radio" :name="group" :value="i">
          {{ choice.label }}
        </label>
      </div>
      <DocsCopyButton :key="json" :source="() => json" label="Copy JSON" compact />
    </div>

    <div class="pair px-4 pt-2 pb-4" :data-missing="field.value === undefined || undefined">
      <div class="min-w-0">
        <div class="flex h-7 items-center justify-between">
          <span>Request header</span>
          <button
            type="button"
            class="-mr-2 inline-flex h-7 w-20 items-center justify-center gap-1 rounded-(--d-r-md) text-default hover:bg-(--d-raised-strong) hover:text-highlighted motion-safe:transition-colors"
            :aria-label="`${action} ${header} header`"
            @click="input = input ? '' : saved[header] || headerExamples.Desktop[header]"
          >
            <UIcon :name="input ? 'i-lucide-minus' : 'i-lucide-plus'" class="size-3.5" />
            {{ action }}
          </button>
        </div>
        <label class="group block font-mono text-xs/5">
          <span class="text-default group-focus-within:text-highlighted">{{ header }}</span>
          <span class="relative mt-1 block">
            <input
              :id="group"
              v-model="input"
              type="text"
              spellcheck="false"
              autocomplete="off"
              autocapitalize="off"
              maxlength="512"
              placeholder="No header"
              :title="input"
              class="ph-no-capture h-8 w-full truncate rounded-(--d-r-md) bg-(--ui-bg) pr-7 pl-2 text-highlighted ring-1 ring-(--d-line-strong) ring-inset placeholder:text-muted hover:ring-(--d-rail) focus:text-clip"
            >
            <UIcon name="i-lucide-pencil" class="pointer-events-none absolute top-2.5 right-2 size-3 text-dimmed group-focus-within:text-(--d-signal-text)" />
          </span>
        </label>
      </div>
      <span class="connection" aria-hidden="true"><i :key="`${header}:${input}`" /></span>
      <output :for="group" class="field min-w-0" aria-atomic="true">
        <span class="flex h-7 items-center">Event field</span>
        <code class="path block w-fit font-mono text-xs/5">{{ field.key }}</code>
        <span class="result d-scroll-x mt-1 block rounded-(--d-r-md) px-2 font-mono text-xs/8">
          <span
            :key="`${header}:${result}`"
            class="value block w-max whitespace-pre"
            :class="{ 'font-sans': field.value === undefined, 'text-(--d-warn)': input && field.value === undefined }"
            :title="result"
          >{{ result }}</span>
        </span>
      </output>
    </div>

    <div class="flex h-11 items-center gap-1 border-t border-(--d-line) pr-2 pl-4 @sm:gap-3">
      <span class="mr-auto @max-[23rem]:hidden">Example request</span>
      <span class="mr-auto @min-[23rem]:hidden">Request</span>
      <div class="flex" role="group" aria-label="Example request">
        <button
          v-for="(example, name) in headerExamples"
          :key="name"
          type="button"
          :aria-pressed="choices.every(({ header }) => headers[header] === example[header])"
          class="h-7 rounded-(--d-r-md) px-2 hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted motion-safe:transition-colors @max-[19rem]:px-1.5 @sm:px-3"
          @click="loadExample(example)"
        >
          {{ name }}
        </button>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.choice:has(:focus-visible) {
  outline: 2px solid var(--d-signal-text);
  outline-offset: 1px;
}

.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 14% minmax(0, 1fr);
  align-items: end;
}

.connection {
  position: relative;
  margin: 0 12px 16px;
  height: 1px;
  color: var(--d-signal-text);
  background: repeating-linear-gradient(90deg, var(--d-rail) 0 3px, transparent 3px 6px);
}

.connection::before, .connection::after {
  content: '';
  position: absolute;
}

.connection::before {
  inset: 0;
  transform-origin: left;
  background: currentColor;
}

.connection::after {
  right: 0;
  top: -3px;
  width: 7px;
  height: 7px;
  border: solid currentColor;
  border-width: 1px 1px 0 0;
  transform: rotate(45deg);
}

.path { color: var(--d-out-key); }
.result {
  color: var(--ui-text-highlighted);
  background: color-mix(in srgb, var(--d-signal) 11%, transparent);
  box-shadow: inset 2px 0 var(--d-signal-text);
}

[data-missing] .connection::before { transform: scaleX(0); }
[data-missing] .connection::after { opacity: 0; }
[data-missing] .path { color: var(--ui-text-muted); text-decoration: line-through; }
[data-missing] .result { color: var(--ui-text-muted); background: transparent; box-shadow: inset 2px 0 var(--d-rail); }

@container (width < 30rem) {
  .pair { grid-template-columns: minmax(0, 1fr); row-gap: 6px; }
  .connection, .field { grid-area: 2 / 1; }
  .connection { align-self: start; width: 19px; margin: 9px 0 0; transform: rotate(90deg); }
  .field > :first-child { padding-left: 24px; }
  .value { --from: translateY(-4px); }
}

@media (prefers-reduced-motion: no-preference) {
  .connection::before { transition: transform 260ms var(--d-ease); }
  .connection::after { transition: opacity 180ms; }
  .path, .result { transition: color 180ms, background-color 220ms, box-shadow 220ms; }
  .value { animation: field-in 240ms var(--d-ease) both; }
  .pair:not([data-missing]) .value { animation-delay: 100ms; }
  .pair:not([data-missing]) .connection i {
    position: absolute;
    top: -1px;
    width: 28%;
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(90deg, transparent, var(--ui-text-highlighted));
    animation: send 320ms ease-out both;
  }
}

@keyframes field-in { from { transform: var(--from, translateX(-4px)); opacity: 0.5; } }
@keyframes send {
  from { opacity: 0; }
  40%, 75% { opacity: 1; }
  to { opacity: 0; transform: translateX(255%); }
}
</style>
