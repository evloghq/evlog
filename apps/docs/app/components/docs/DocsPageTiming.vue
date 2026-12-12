<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import type { DocsRequest } from '~/composables/useDocsRequest'

const props = defineProps<{ request: DocsRequest, navigation: boolean }>()
const notes = {
  'Before request': 'Browser setup, including any new connection.',
  'Wait for first byte': 'Network travel and server response time.',
  'Receive HTML': 'From the first byte of HTML to the last.',
  'Load document': 'The browser didn’t report a first byte time.',
  'Resolve route': 'Nuxt matches the route and runs middleware.',
  'Render page': 'Nuxt loads page data and renders the view.',
  'Change page': 'Nuxt switches views in the current document.',
}
const rows = computed(() => timingRows(props.request.phases, props.request.ms))
const over = ref<number>()
const tab = ref<'timing' | 'event'>('timing')
const trigger = createReusableTemplate()
const activated = ref(false)

const pageEvent = computed(() => ({
  method: props.navigation ? 'NAV' : 'GET',
  path: props.request.path,
  ...(props.request.status ? { status: props.request.status } : {}),
  duration: formatTook(props.request.ms),
  durationMs: Math.round(props.request.ms * 10) / 10,
  phases: Object.fromEntries(rows.value.map(row => [row.label, row.duration])),
}))
const copyEvent = () => JSON.stringify(pageEvent.value, null, 2)
</script>

<template>
  <trigger.define>
    <button
      type="button"
      class="timing-trigger -mx-1.5 -my-1 inline-flex items-center gap-2 rounded-(--d-r-md) px-1.5 py-1 text-muted transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted data-[state=open]:bg-(--d-raised-strong) data-[state=open]:text-highlighted"
    >
      <span class="sr-only">Page timing: </span>
      <span v-if="request.status" :class="request.status < 400 ? 'timing-ok' : 'text-(--d-out-error)'">{{ request.status }}</span>
      <span><span v-if="request.status" class="text-dimmed">in </span>{{ formatTook(request.ms) }}</span>
      <span class="timing-icon flex h-3 items-center gap-[2px]" aria-hidden="true">
        <i v-for="n in 5" :key="n" class="w-[1.5px] rounded-full bg-current" />
      </span>
    </button>
  </trigger.define>

  <trigger.reuse v-if="!activated" aria-haspopup="dialog" aria-expanded="false" @click="activated = true" />
  <UPopover
    v-else
    default-open
    :content="{ align: 'end', sideOffset: 9, collisionPadding: 12 }"
    :ui="{ content: 'd-preview-card z-50 w-[min(22rem,calc(100vw-2rem))] rounded-(--d-r-lg) bg-[#101013] shadow-none ring-0' }"
    @update:open="over = undefined"
  >
    <trigger.reuse />
    <template #content>
      <div class="px-4 pt-3 pb-2 text-[12.5px]/5 text-default">
        <div class="flex items-center justify-between gap-2 text-[13px] font-medium text-highlighted">
          <span>{{ navigation ? 'Client navigation' : 'Document request' }}</span>
          <div role="group" aria-label="Inspector view" class="relative grid grid-cols-2 items-center text-[11.5px] font-normal">
            <span
              aria-hidden="true"
              class="absolute inset-y-0 left-0 w-1/2 rounded-(--d-r-sm) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-(--d-ease)"
              :class="{ 'translate-x-full': tab === 'event' }"
            />
            <button
              type="button"
              class="relative h-6 px-2 transition-colors"
              :class="tab === 'timing' ? 'text-highlighted' : 'text-dimmed hover:text-default'"
              :aria-pressed="tab === 'timing'"
              @click="tab = 'timing'"
            >
              Timing
            </button>
            <button
              type="button"
              class="relative h-6 px-2 transition-colors"
              :class="tab === 'event' ? 'text-highlighted' : 'text-dimmed hover:text-default'"
              :aria-pressed="tab === 'event'"
              @click="tab = 'event'"
            >
              Event
            </button>
          </div>
        </div>

        <template v-if="tab === 'timing'">
          <div v-if="request.ms" class="timing-ruler flex h-9 gap-1" aria-hidden="true" @pointerleave="over = undefined">
            <span
              v-for="(row, i) in rows"
              :key="row.label"
              class="timing-phase flex items-center empty:hidden"
              :style="{ flex: row.ticks }"
              :data-lit="over === i"
              @pointerenter="over = i"
            >
              <i v-for="n in row.ticks" :key="n" class="grid h-full flex-1 items-center" />
            </span>
          </div>
          <p v-else class="py-2 text-muted">
            The browser clock recorded no elapsed time.
          </p>

          <dl @pointerleave="over = undefined">
            <div
              v-for="(row, i) in rows"
              :key="row.label"
              class="timing-phase grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 border-t border-(--d-line) py-2"
              :data-lit="over === i"
              @pointerenter="over = i"
            >
              <dt class="flex items-center gap-2 font-medium">
                <span class="timing-mark h-2.5 w-[3px] rounded-full" />{{ row.label }}
              </dt>
              <dd class="font-mono text-xs text-muted">
                {{ row.share }}
              </dd>
              <dd class="min-w-[6ch] text-right font-mono text-xs">
                {{ row.duration }}
              </dd>
              <dd class="col-span-3 pl-[11px] text-pretty text-muted">
                {{ notes[row.label] }}
              </dd>
            </div>
          </dl>
        </template>

        <div v-else class="mt-2.5 border-t border-(--d-line) pt-2.5">
          <div class="font-mono text-[11.5px]/5 text-default">
            <p class="truncate text-highlighted">
              <span class="text-(--d-out-key)">INFO</span> {{ pageEvent.method }} {{ pageEvent.path }}
              <span v-if="pageEvent.status" class="timing-ok">{{ pageEvent.status }}</span>
              <span class="text-dimmed"> in {{ pageEvent.duration }}</span>
            </p>
            <ul class="d-rail mt-1">
              <li v-for="row in rows" :key="row.label" class="py-0.5 text-[11.5px]/5">
                <span class="text-(--d-out-key)">{{ row.label.toLowerCase().replaceAll(' ', '_') }}:</span>
                <span class="ml-1.5 text-default">{{ row.duration }}</span>
                <span v-if="row.share" class="ml-1.5 text-dimmed">({{ row.share }})</span>
              </li>
            </ul>
          </div>
          <div class="mt-2 flex items-center justify-between border-t border-(--d-line) pt-2 text-[11.5px] text-dimmed">
            <span>Measured in this browser</span>
            <DocsCopyButton label="Copy JSON" :source="copyEvent" compact />
          </div>
        </div>
      </div>
    </template>
  </UPopover>
</template>

<style scoped>
.timing-ok {
  color: color-mix(in oklab, var(--d-out-ok) 25%, var(--ui-text-muted));
}

.timing-icon i { height: 4px; }
.timing-icon i:nth-child(even) { height: 8px; }
.timing-icon i:nth-child(3) { height: 12px; }

.timing-trigger:is(:hover, [data-state='open']) .timing-icon {
  color: var(--d-signal-text);
}

.timing-trigger:is(:hover, [data-state='open']) i:nth-child(even) { transform: scaleY(1.5); }
.timing-trigger:is(:hover, [data-state='open']) i:nth-child(3) { transform: scaleY(0.55); }

.timing-phase { --phase: var(--ui-text-muted); }
.timing-phase:nth-child(2) { --phase: var(--ui-text-highlighted); }
.timing-phase:nth-child(3) { --phase: var(--ui-text-dimmed); }
.timing-phase[data-lit='true'] { --phase: var(--d-signal-text); }
.timing-ruler:has([data-lit='true']:not(:empty)) [data-lit='false'] { opacity: 0.45; }
.timing-phase[data-lit='true'] dt { color: var(--phase); }
.timing-mark { background: var(--phase); }

.timing-ruler i::before {
  content: '';
  justify-self: center;
  width: 2px;
  height: 13px;
  border-radius: 2px;
  background: var(--phase);
}

@media (prefers-reduced-motion: no-preference) {
  .timing-phase, dt, .timing-icon, .timing-icon i, .timing-mark, .timing-ruler i::before {
    transition: transform 210ms var(--d-ease), opacity 180ms, color 180ms, background-color 180ms;
  }

  .timing-ruler i:hover::before { transform: scaleY(1.85); }
  .timing-ruler i:has(+ i:hover)::before, .timing-ruler i:hover + i::before { transform: scaleY(1.45); }
  .timing-ruler i:has(+ i + i:hover)::before, .timing-ruler i:hover + i + i::before { transform: scaleY(1.16); }
}
</style>
