<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { EventView } from '~/composables/useEventRail'

const props = defineProps<{
  /** Step of the page's scenario that this code brings the event to. */
  step: string
  /** Scenario name, when the page has no `event` key in its frontmatter. */
  scenario?: string
}>()

const page = inject(DOCS_PAGE, undefined)
const name = computed(() => props.scenario ?? page?.scenario.value)
const data = computed(() => (name.value ? eventScenarios[name.value] : undefined))
const steps = computed(() => data.value?.steps ?? [])
const index = computed(() => steps.value.findIndex(step => step.id === props.step))
const current = computed(() => steps.value[index.value])
// Each output keeps its own view: a choice shared across the page would resize every other output.
const view = ref<EventView>('pretty')
const changes = computed(() => eventChanges(steps.value, index.value))
const lines = computed(() => view.value === 'json' ? jsonLines(steps.value, index.value) : prettyLines(steps.value, index.value))
const added = computed(() => [...new Set(lines.value.filter(line => line.added).map(line => line.field))])
const copyJson = () => JSON.stringify(current.value!.event, null, 2)

const status = computed(() => {
  const event = current.value?.event
  if (current.value && !event) return { label: 'dropped', tone: undefined }
  const code = event?.status
  return typeof code === 'number' ? { label: String(code), tone: code >= 400 ? 'error' : 'ok' } : undefined
})

// A script emits by itself; a route's event comes from a request sent through the integration.
const source = computed(() => data.value?.via === 'evlog'
  ? `Printed by evlog ${data.value.evlog} when this code ran.`
  : `Printed by evlog ${data.value?.evlog} for a request through ${data.value?.via}.`)

const replay = ref(0)
const duration = computed(() => current.value?.event?.durationMs)

// Terminal and JSON differ in length; the window changes height in one movement instead of jumping.
const screen = useTemplateRef<HTMLElement>('screen')
const height = ref<number>()
useResizeObserver(screen, ([entry]) => {
  height.value = entry?.borderBoxSize[0]?.blockSize
})
</script>

<template>
  <div :id="`step-${step}`" data-section="emits" :data-emits="step" class="emits scroll-mt-24">
    <div class="emits-code">
      <slot />
    </div>

    <!-- Joined to the code above it: one block, what was written and what it printed. -->
    <figure v-if="current && (!page || page.complete.value)" class="emits-out d-block" :style="{ '--sweep': `${drawTime(Number(duration) || 240) + 240}ms` }">
      <figcaption class="flex h-10 items-center gap-1 border-b border-(--d-line) pr-1.5 pl-3 text-[12.5px] text-dimmed sm:gap-2 sm:pl-4">
        <svg viewBox="0 0 12 12" class="hidden size-3 sm:block" fill="none" aria-hidden="true">
          <path d="M2.5 2v4.5a1.5 1.5 0 0 0 1.5 1.5h5.5M7.5 6 9.5 8l-2 2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span :class="status && 'max-[380px]:sr-only'">Output</span>
        <span
          v-if="status"
          class="rounded-(--d-r-sm) px-1.5 py-px font-mono text-[11px]"
          :class="status.tone === 'error' ? 'bg-(--d-out-error)/10 text-(--d-out-error)' : status.tone === 'ok' ? 'bg-(--d-out-ok)/10 text-(--d-out-ok)' : 'bg-(--d-raised-strong) text-muted'"
        >{{ status.label }}</span>
        <span v-if="typeof duration === 'number'" class="hidden font-mono text-[11.5px] sm:inline">{{ formatTook(duration) }}</span>
        <DocsEventViewSwitch v-if="current.event" v-model="view" :compare="changes.length > 0" class="ml-auto" />
        <button
          v-if="current.event"
          type="button"
          class="group/run grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted motion-reduce:hidden"
          aria-label="Replay output"
          title="Replay output"
          @click="replay++"
        >
          <svg
            :key="replay"
            viewBox="0 0 12 12"
            class="size-3 transition-transform duration-200 ease-(--d-ease) group-hover/run:-rotate-45"
            :class="{ 'emits-spin': replay }"
            fill="none"
            aria-hidden="true"
          >
            <path d="M2 6a4 4 0 1 0 1.3-2.95M2 2v2.2h2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </figcaption>

      <div class="relative d-resize" :style="{ height: height ? `${height}px` : undefined }">
        <div ref="screen">
          <Transition name="event-view">
            <DocsEvent :key="view" :current :view :lines :changes />
          </Transition>
        </div>
        <span v-if="replay" :key="replay" class="emits-sweep" aria-hidden="true" />
      </div>

      <div class="emits-note" :title="source">
        <span v-if="view === 'changes'">Compared with <span class="text-default">{{ steps[index - 1]?.label }}</span></span>
        <template v-else-if="added.length">
          <i aria-hidden="true" />
          <span>Added here: <span class="font-mono text-[12px] text-default">{{ added.join(', ') }}</span></span>
        </template>
        <span v-else>evlog {{ data?.evlog }}</span>
        <span class="sr-only">{{ source }}</span>
        <DocsCopyButton v-if="current.event" class="ml-auto shrink-0" label="Copy JSON" :source="copyJson" />
      </div>
    </figure>
  </div>
</template>

<style scoped>
.emits {
  margin: 1.75rem 0;
}

.emits-code > :deep(:first-child) {
  margin-top: 0;
}

.emits-code > :deep(:last-child) {
  margin-bottom: 0;
}

.emits-code:has(+ .emits-out) > :deep(:last-child) {
  border-bottom-right-radius: 0;
  border-bottom-left-radius: 0;
}

/* A figure in place of code: its frame joins the output, and its caption moves below both. */
.emits:has(> .emits-code > figure) {
  display: flex;
  flex-direction: column;
}

.emits-code:has(> figure),
.emits-code > :deep(figure) {
  display: contents;
}

.emits-code > :deep(figure > .d-figure-frame) {
  border-bottom-right-radius: 0;
  border-bottom-left-radius: 0;
}

.emits-code > :deep(figure > .d-figure-caption) {
  order: 1;
}

.emits-out {
  overflow: hidden;
  border-radius: 0 0 var(--d-r-lg) var(--d-r-lg);
}

@media (prefers-reduced-motion: reduce) {
  .event-view-leave-active {
    display: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .event-view-leave-active {
    position: absolute;
    inset: 0 0 auto;
    pointer-events: none;
    transition: opacity 140ms ease-out;
  }

  .event-view-enter-active {
    transition: opacity 140ms ease-out;
  }

  .event-view-enter-from,
  .event-view-leave-to {
    opacity: 0;
  }

  .emits-spin {
    animation: emits-spin var(--sweep) var(--d-ease);
  }

  .emits-sweep {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(transparent 59%, var(--d-signal) 98%, var(--d-signal-text));
    animation: emits-sweep var(--sweep) cubic-bezier(0.25, 0.1, 0.3, 1) both;
  }
}

@keyframes emits-spin {
  from { transform: rotate(1turn); }
}

@keyframes emits-sweep {
  from { transform: translateY(-100%); opacity: 0; }
  18%, 58% { opacity: 0.16; }
  to { transform: translateY(40%); opacity: 0; }
}

.emits-note {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.5rem 0.375rem 1rem;
  border-top: 1px solid var(--d-line);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--ui-text-dimmed);
  overflow-wrap: anywhere;
}

.emits-note > i {
  flex: none;
  width: 2px;
  height: 12px;
  border-radius: 1px;
  background: var(--d-signal);
}
</style>
