<script setup lang="ts">
import type { EventView } from '~/composables/useEventRail'
import type { EventLine, EventStep } from '~/utils/events'

const props = defineProps<{
  current: EventStep
  view: EventView
  lines: EventLine[]
  changes: ReturnType<typeof eventChanges>
  /** Fields currently spotlighted from code hover/focus or output hover/focus. */
  focusedFields?: string[]
  /** Incrementing counter to run a sequential line arrival replay. */
  replaySeq?: number
}>()

const emit = defineEmits<{
  'focus-field': [field: string | undefined]
}>()

const { copy, copied, text } = useDocsClipboard()
const copiedPath = computed(() => copied.value ? text.value : undefined)

function topField(path: string) {
  return path.split(/[.[]/)[0] || path
}

function isFocused(field: string) {
  return Boolean(props.focusedFields?.length && props.focusedFields.includes(field))
}

function isDimmed(field: string) {
  return Boolean(props.focusedFields?.length && !props.focusedFields.includes(field) && field !== 'head')
}
</script>

<template>
  <p v-if="current.dropped" class="px-4 py-3.5 font-mono text-[12.5px]/[1.75] text-dimmed">
    {{ current.dropped }}
  </p>
  <dl
    v-else-if="view === 'changes'"
    class="grid grid-cols-[fit-content(42%)_minmax(0,1fr)] gap-x-4 px-4 py-3 font-mono text-[12.5px]/[1.75] wrap-anywhere"
    :aria-label="`Changes after ${current.label}`"
    @pointerleave="emit('focus-field', undefined)"
  >
    <div
      v-for="{ field, before, after } in changes"
      :key="field"
      class="change-row col-span-2 rounded-(--d-r-sm) py-1 min-[380px]:grid min-[380px]:grid-cols-subgrid min-[380px]:py-0.5"
      :data-focused="isFocused(topField(field)) || undefined"
      :data-dimmed="isDimmed(topField(field)) || undefined"
      @pointerenter="emit('focus-field', topField(field))"
      @focusin="emit('focus-field', topField(field))"
      @focusout="emit('focus-field', undefined)"
    >
      <dt>
        <span class="sr-only">{{ before === undefined ? 'Added' : after === undefined ? 'Removed' : 'Changed' }}</span>
        <button
          type="button"
          class="field-path flex items-start gap-1.5 rounded-(--d-r-sm) text-left text-(--d-out-key)"
          :aria-label="copiedPath === field ? `Copied ${field}` : `Copy field path: ${field}`"
          :data-copied="copiedPath === field || undefined"
          title="Copy field path"
          @click="copy(field)"
        >
          <span class="d-stack h-[1lh] w-3 shrink-0 place-items-center" aria-hidden="true">
            <span v-if="before === undefined" class="text-(--d-out-ok)">+</span>
            <span v-else-if="after === undefined" class="text-(--d-out-error)">−</span>
            <span v-else class="text-dimmed">~</span>
            <UIcon name="i-lucide-copy" class="field-copy size-3" />
            <svg
              viewBox="0 0 12 12"
              class="size-3"
              fill="none"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M2.5 6.4 4.9 8.7 9.5 3.6" stroke-width="1.5" pathLength="1" class="d-check" :data-on="copiedPath === field" />
            </svg>
          </span>
          {{ field }}
        </button>
      </dt>
      <dd class="flex flex-wrap gap-x-2 text-default max-[380px]:pl-[18px]">
        <span v-if="before !== undefined" class="text-dimmed" :class="{ 'line-through': after === undefined }">{{ before }}</span>
        <span v-if="after !== undefined" :class="eventToneClass[eventValueTone(field, after)]"><span v-if="before !== undefined" class="mr-2 text-muted">→</span>{{ after }}</span>
      </dd>
    </div>
  </dl>
  <pre
    v-else
    :key="replaySeq"
    class="py-3.5 font-mono text-[12.5px]/[1.75]"
    :class="{ 'is-replaying': Boolean(replaySeq) }"
    :aria-label="`Event after ${current.label}`"
    @pointerleave="emit('focus-field', undefined)"
  ><DocsEventText
    v-for="(line, i) in lines"
    :key="line.key"
    :spans="line.spans"
    class="event-line"
    :data-field="line.field"
    :data-added="line.added || undefined"
    :data-focused="isFocused(line.field) || undefined"
    :data-dimmed="isDimmed(line.field) || undefined"
    :style="replaySeq ? { '--line-i': i } : undefined"
    @pointerenter="line.field !== 'head' ? emit('focus-field', line.field) : emit('focus-field', undefined)"
  /></pre>
</template>

<style scoped>
.field-path:is(:hover, :focus-visible) {
  color: var(--ui-text-highlighted);
}

.field-path[data-copied] {
  color: var(--d-out-ok);
}

.field-copy,
.field-path:is(:hover, :focus-visible, [data-copied]) .d-stack > :first-child {
  opacity: 0;
}

.field-path:is(:hover, :focus-visible):not([data-copied]) .field-copy {
  opacity: 1;
}

@media (prefers-reduced-motion: no-preference) {
  .field-path,
  .field-path .d-stack > *,
  .event-line,
  .change-row {
    transition: opacity 150ms ease, color 180ms ease, background-color 150ms ease;
  }

  .is-replaying .event-line {
    animation: event-line-arrive 200ms var(--d-ease) backwards;
    animation-delay: calc(min(var(--line-i, 0), 20) * 26ms);
  }
}

@keyframes event-line-arrive {
  from {
    opacity: 0.15;
    transform: translateY(2px);
  }
}

.event-line {
  margin-inline: 1rem;
}

/* Blue means added: the lines this step put on the event. */
.event-line[data-added]::before {
  content: '';
  position: absolute;
  inset: 0 -1rem;
  border-left: 2px solid var(--d-signal);
  background: color-mix(in srgb, var(--d-signal) 7%, transparent);
  pointer-events: none;
}

/* Bidirectional code-to-event spotlight: highlights the exact field without shifting text. */
.event-line[data-focused] {
  --event-rail: var(--d-signal-text);
}

.event-line[data-focused]::after {
  content: '';
  position: absolute;
  inset: 0 -1rem;
  border-left: 2px solid var(--d-signal-bright);
  background: color-mix(in srgb, var(--d-signal) 13%, transparent);
  pointer-events: none;
}

.event-line[data-dimmed],
.change-row[data-dimmed] {
  opacity: 0.42;
}

.change-row[data-focused] {
  background: color-mix(in srgb, var(--d-signal) 10%, transparent);
}
</style>
