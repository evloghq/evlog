<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { EventView } from '../../composables/useEventRail'
import { ensureCodeLines, matchCodeFields } from '../../utils/codeLink'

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
const eventKeys = computed(() => Object.keys(current.value?.event ?? {}))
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
const codeHost = useTemplateRef<HTMLElement>('codeHost')
const height = ref<number>()
useResizeObserver(screen, ([entry]) => {
  height.value = entry?.borderBoxSize[0]?.blockSize
})

// Bidirectional code-to-event field linking: hover or keyboard focus on a code line
// highlights the event fields it produces, and hovering/clicking an event field lights the code lines.
function readLineFields(target: EventTarget | null): string[] {
  const line = (target as HTMLElement | null)?.closest<HTMLElement>('.line[data-emits-fields]')
  return line?.dataset.emitsFields?.split(' ').filter(Boolean) ?? []
}

const hoveredFields = ref<string[]>([])
const lockedFields = ref<string[]>([])
const activeFields = computed(() => hoveredFields.value.length ? hoveredFields.value : lockedFields.value)

let annotating = false

function annotateCodeLines() {
  if (annotating) return
  const host = codeHost.value
  const fields = eventKeys.value
  if (!host || !fields.length) return
  annotating = true
  try {
    for (const pre of host.querySelectorAll<HTMLElement>('pre')) {
      const lineEls = ensureCodeLines(pre)
      if (!lineEls.length) continue
      const matches = matchCodeFields(lineEls.map(el => el.textContent ?? ''), fields)
      lineEls.forEach((el, i) => {
        const linked = matches[i] ?? []
        if (linked.length) {
          el.dataset.emitsFields = linked.join(' ')
          el.tabIndex = 0
          el.setAttribute('aria-label', `Highlights ${linked.join(', ')} in emitted event`)
        } else {
          delete el.dataset.emitsFields
          el.removeAttribute('tabindex')
          el.removeAttribute('aria-label')
        }
      })
    }
  } finally {
    annotating = false
  }
}

function syncCodeHighlight(fields: string[]) {
  const host = codeHost.value
  if (!host) return
  for (const el of host.querySelectorAll<HTMLElement>('.line[data-emits-fields]')) {
    const list = el.dataset.emitsFields?.split(' ') ?? []
    if (fields.some(field => list.includes(field))) el.dataset.emitsActive = 'true'
    else delete el.dataset.emitsActive
  }
}

let mutationObserver: MutationObserver | undefined

onMounted(() => {
  annotateCodeLines()
  if (codeHost.value) {
    mutationObserver = new MutationObserver(() => {
      annotateCodeLines()
      syncCodeHighlight(activeFields.value)
    })
    mutationObserver.observe(codeHost.value, { childList: true, subtree: true })
  }
})

onBeforeUnmount(() => {
  mutationObserver?.disconnect()
})

watch([eventKeys, () => page?.complete.value], () => {
  nextTick(() => {
    annotateCodeLines()
    syncCodeHighlight(activeFields.value)
  })
})

watch(activeFields, syncCodeHighlight)

function onCodePointerMove(event: PointerEvent) {
  const next = readLineFields(event.target)
  if (next.join(' ') !== hoveredFields.value.join(' ')) hoveredFields.value = next
}

function onCodeFocusIn(event: FocusEvent) {
  const next = readLineFields(event.target)
  if (next.length) hoveredFields.value = next
}

function onCodeFocusOut() {
  hoveredFields.value = []
}

function onCodeKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const fields = readLineFields(event.target)
  if (!fields.length) return
  event.preventDefault()
  const key = fields.join(' ')
  lockedFields.value = lockedFields.value.join(' ') === key ? [] : fields
}

function toggleFieldChip(field: string) {
  lockedFields.value = lockedFields.value.length === 1 && lockedFields.value[0] === field ? [] : [field]
}
</script>

<template>
  <div :id="`step-${step}`" data-section="emits" :data-emits="step" class="emits scroll-mt-24">
    <div
      ref="codeHost"
      class="emits-code"
      @pointermove="onCodePointerMove"
      @pointerleave="hoveredFields = []"
      @focusin="onCodeFocusIn"
      @focusout="onCodeFocusOut"
      @keydown="onCodeKeyDown"
    >
      <slot />
    </div>

    <!-- Joined to the code above it: one block, what was written and what it printed. -->
    <figure v-if="current && (!page || page.complete.value)" class="emits-out d-block">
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
            <DocsEvent
              :key="view"
              :current
              :view
              :lines
              :changes
              :focused-fields="activeFields"
              :replay-seq="replay"
              @focus-field="hoveredFields = $event ? [$event] : []"
            />
          </Transition>
        </div>
      </div>

      <div class="emits-note" :title="source">
        <span v-if="view === 'changes'">Compared with <span class="text-default">{{ steps[index - 1]?.label }}</span></span>
        <template v-else-if="added.length">
          <i aria-hidden="true" />
          <span class="flex flex-wrap items-center gap-1">
            <span>Added here:</span>
            <button
              v-for="field in added"
              :key="field"
              type="button"
              class="rounded-(--d-r-sm) px-1.5 py-px font-mono text-[11.5px] transition-colors duration-150"
              :class="activeFields.includes(field) ? 'bg-(--d-signal)/15 text-highlighted' : 'text-default hover:bg-(--d-raised-strong) hover:text-highlighted'"
              :aria-pressed="lockedFields.length === 1 && lockedFields[0] === field"
              @pointerenter="hoveredFields = [field]"
              @pointerleave="hoveredFields = []"
              @click="toggleFieldChip(field)"
            >
              {{ field }}
            </button>
          </span>
        </template>
        <span v-else-if="activeFields.length" class="font-mono text-[11.5px] text-default">Field: {{ activeFields.join(', ') }}</span>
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

/* Interactive lines in the code block that map to emitted fields. */
.emits-code :deep(.line[data-emits-fields]) {
  position: relative;
  margin-inline: -1rem;
  padding-inline: 1rem;
  border-left: 2px solid transparent;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.emits-code :deep(.line[data-emits-fields]:hover),
.emits-code :deep(.line[data-emits-fields]:focus-visible),
.emits-code :deep(.line[data-emits-active='true']) {
  border-left-color: var(--d-signal-bright);
  background: color-mix(in srgb, var(--d-signal) 10%, transparent);
  outline: none;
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
    transition: opacity 160ms var(--d-ease), transform 160ms var(--d-ease);
  }

  .event-view-enter-active {
    transition: opacity 200ms var(--d-ease), transform 200ms var(--d-ease);
  }

  .event-view-enter-from {
    opacity: 0;
    transform: translateY(3px);
  }

  .event-view-leave-to {
    opacity: 0;
    transform: translateY(-2px);
  }

  .emits-spin {
    animation: emits-spin 420ms var(--d-ease);
  }
}

@keyframes emits-spin {
  from { transform: rotate(1turn); }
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
