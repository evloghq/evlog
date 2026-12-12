<script setup lang="ts">
const props = defineProps<{
  /** One sentence under the frame saying what the figure shows. */
  caption?: string
  /** Shows the replay button once the figure has played. */
  finished?: boolean
  /** Reduced motion: the figure never plays, so there is nothing to replay. */
  still?: boolean
  /** The figure is running its sequence. */
  playing?: boolean
  /** The figure is paused mid-sequence. */
  paused?: boolean
  /** Length of the sequence in milliseconds, for the progress line. */
  duration?: number
  /** Optional step indicator (`current` / `total`) for figures with stepping transport. */
  step?: number
  totalSteps?: number
  /** Optional explicit progress ratio (`0..1`) when scrubbing manually. */
  progress?: number
}>()

defineEmits<{
  replay: []
  toggle: []
  prev: []
  next: []
}>()

// The frame is what the reader sees arrive: inside a `::emits` block the figure element has no box of its own.
const frame = useTemplateRef<HTMLElement>('frame')
defineExpose({ frame })

const hasTransport = computed(() => !props.still && (props.playing || props.finished || props.totalSteps))
const canStep = computed(() => typeof props.step === 'number' && typeof props.totalSteps === 'number' && props.totalSteps > 1)
</script>

<template>
  <figure class="d-figure not-prose my-10">
    <div ref="frame" class="d-figure-frame d-block relative overflow-hidden rounded-(--d-r-lg) bg-(--d-raised)">
      <slot />

      <!-- Drawn on the frame's own bottom edge, like the reading progress on the top bar's hairline. -->
      <span
        v-if="typeof props.progress === 'number'"
        aria-hidden="true"
        class="d-figure-progress d-figure-progress-manual"
        :style="{ transform: `scaleX(${Math.max(0, Math.min(1, props.progress))})` }"
      />
      <span
        v-else-if="props.duration"
        aria-hidden="true"
        class="d-figure-progress"
        :data-state="props.playing ? (props.paused ? 'paused' : 'playing') : props.finished ? 'done' : 'idle'"
        :style="{ animationDuration: `${props.duration}ms` }"
      />
    </div>

    <figcaption v-if="props.caption || hasTransport" class="d-figure-caption mt-2.5 flex items-start gap-3">
      <span v-if="props.caption" class="pt-0.5 text-[13px]/5 text-pretty text-dimmed">
        {{ props.caption }}
      </span>
      <div
        v-if="hasTransport"
        class="ml-auto flex shrink-0 items-center gap-0.5 rounded-(--d-r-md) transition-opacity duration-200"
        :class="props.playing || props.finished || canStep ? 'opacity-100' : 'pointer-events-none opacity-0'"
      >
        <template v-if="canStep">
          <button
            type="button"
            class="grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-[color,background-color,transform] duration-150 enabled:hover:bg-(--d-raised-strong) enabled:hover:text-highlighted enabled:active:scale-[0.94] disabled:opacity-30"
            :disabled="props.step! <= 0"
            aria-label="Previous step"
            title="Previous step"
            @click="$emit('prev')"
          >
            <svg viewBox="0 0 12 12" class="size-3" fill="none" aria-hidden="true">
              <path d="M7.5 2.5 4 6l3.5 3.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <span class="min-w-[4.5ch] text-center font-mono text-[11px] text-dimmed tabular-nums" aria-hidden="true">
            {{ props.step! + 1 }}/{{ props.totalSteps }}
          </span>
          <button
            type="button"
            class="grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-[color,background-color,transform] duration-150 enabled:hover:bg-(--d-raised-strong) enabled:hover:text-highlighted enabled:active:scale-[0.94] disabled:opacity-30"
            :disabled="props.step! >= props.totalSteps! - 1"
            aria-label="Next step"
            title="Next step"
            @click="$emit('next')"
          >
            <svg viewBox="0 0 12 12" class="size-3" fill="none" aria-hidden="true">
              <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </template>

        <button
          v-if="props.playing"
          type="button"
          class="grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-[color,background-color,transform] duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted active:scale-[0.94]"
          :aria-label="props.paused ? 'Resume' : 'Pause'"
          :title="props.paused ? 'Resume' : 'Pause'"
          @click="$emit('toggle')"
        >
          <svg v-if="props.paused" viewBox="0 0 12 12" class="size-3" fill="currentColor" aria-hidden="true">
            <path d="M3.2 2.2 9.8 6l-6.6 3.8V2.2Z" />
          </svg>
          <svg v-else viewBox="0 0 12 12" class="size-3" fill="currentColor" aria-hidden="true">
            <rect x="2.75" y="2.25" width="2.25" height="7.5" rx="0.6" />
            <rect x="7" y="2.25" width="2.25" height="7.5" rx="0.6" />
          </svg>
        </button>

        <button
          type="button"
          class="group/replay grid size-7 shrink-0 place-items-center rounded-(--d-r-md) text-dimmed transition-[color,background-color,opacity,transform] duration-200 hover:bg-(--d-raised-strong) hover:text-highlighted active:scale-[0.94]"
          :class="props.finished || props.playing || canStep ? 'opacity-100' : 'pointer-events-none opacity-0'"
          :tabindex="props.finished || props.playing || canStep ? 0 : -1"
          aria-label="Play again"
          title="Play again"
          @click="$emit('replay')"
        >
          <svg viewBox="0 0 12 12" class="size-3 transition-transform duration-500 ease-(--d-ease) group-hover/replay:rotate-[-45deg]" fill="none" aria-hidden="true">
            <path d="M2 6a4 4 0 1 0 1.3-2.95M2 2v2.2h2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </figcaption>
  </figure>
</template>

<style scoped>
.d-figure-progress {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1px;
  background: var(--ui-text-dimmed);
  opacity: 0;
  transform: scaleX(0);
  transform-origin: left;
  transition: opacity 400ms ease;
}

.d-figure-progress-manual {
  opacity: 0.9;
  background: var(--d-signal-text);
  transition: transform 220ms var(--d-ease), opacity 200ms ease;
}

.d-figure-progress[data-state='playing'] {
  opacity: 1;
  animation-name: d-figure-progress;
  animation-timing-function: linear;
  animation-fill-mode: both;
}

.d-figure-progress[data-state='paused'] {
  opacity: 1;
  animation-name: d-figure-progress;
  animation-timing-function: linear;
  animation-fill-mode: both;
  animation-play-state: paused;
}

.d-figure-progress[data-state='done'] {
  transform: none;
}

@keyframes d-figure-progress {
  to { transform: scaleX(1); }
}

@media (prefers-reduced-motion: reduce) {
  .d-figure-progress {
    display: none;
  }
}
</style>
