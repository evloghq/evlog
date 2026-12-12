<script setup lang="ts">
import { redactionPreview } from '../../utils/redaction'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsLiveOption from '../docs/DocsLiveOption.vue'

const original = ref(false)
const paths = ref<string[]>([])
const preview = computed(() => redactionPreview(paths.value))

function toggle(key: string) {
  original.value = false
  const index = paths.value.indexOf(key)
  if (index === -1) paths.value.push(key)
  else paths.value.splice(index, 1)
}

function reset() {
  paths.value = []
  original.value = false
}
</script>

<template>
  <DocsFigure
    class="@container"
    data-section="redaction-stream"
    caption="Select a field to replace its whole value. A path runs before the built-ins, so even the last four digits of the card disappear."
    still
  >
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) pr-2 pl-4 text-[12.5px]">
      <span class="font-medium text-default" aria-live="polite">{{ original ? 'Before redaction' : 'At the drain' }}</span>
      <button
        type="button"
        class="inline-flex h-7 items-center gap-2 rounded-(--d-r-md) px-2 text-muted transition-colors hover:bg-(--d-raised-strong) hover:text-highlighted"
        @click="original = !original"
      >
        <UIcon :name="original ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-3.5" />
        {{ original ? 'Show output' : 'Show originals' }}
      </button>
    </div>
    <div class="p-2" role="group" aria-label="Replace fields by path">
      <button
        v-for="field in preview.fields"
        :key="field.key"
        type="button"
        class="field w-full rounded-(--d-r-md) px-2 text-left font-mono text-[12.5px] text-muted transition-colors enabled:hover:bg-(--d-raised-strong) enabled:hover:text-highlighted"
        :aria-pressed="field.selected"
        :disabled="field.rule === 'secrets'"
        @click="toggle(field.key)"
      >
        <UIcon v-if="field.rule === 'secrets'" name="i-lucide-lock-keyhole" class="size-3.5 text-dimmed" />
        <svg v-else class="size-3.5" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <rect
            x="1"
            y="1"
            width="12"
            height="12"
            rx="3"
            stroke="currentColor"
          />
          <path
            d="m4 7 2 2 4-4"
            stroke="white"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
          />
        </svg>
        <span>{{ field.key }}</span>
        <span class="value d-stack min-w-0 text-default">
          <span class="invisible" aria-hidden="true">{{ field.raw }}</span>
          <span :key="original ? field.raw : field.value" class="ink" :class="{ 'text-(--d-signal-text)': field.selected && !original }">{{ original ? field.raw : field.value }}</span>
        </span>
        <span class="rule text-right font-sans text-xs" :class="field.selected ? 'text-(--d-signal-text)' : 'text-dimmed'">{{ original ? '' : field.reason }}</span>
      </button>
    </div>
    <DocsLiveOption :option="preview.option" :highlight="paths.at(-1)" :changed="paths.length > 0" @reset="reset" />
  </DocsFigure>
</template>

<style scoped>
.field {
  display: grid;
  grid-template-columns: 14px 10rem minmax(0, 1fr) 5.5rem;
  align-items: center;
  column-gap: 12px;
  min-height: 36px;
  line-height: 20px;
}

.field svg { color: var(--d-rail); }
.field:hover svg { color: var(--ui-text-muted); }
.field path { stroke-dasharray: 1; stroke-dashoffset: 1; }
.field[aria-pressed='true'] svg { color: var(--d-signal); fill: currentColor; }
.field[aria-pressed='true'] path { stroke-dashoffset: 0; fill: none; }
.value { overflow-wrap: anywhere; }
.ink { justify-self: start; }

@container (width < 36rem) {
  .field {
    grid-template-columns: 14px 1fr auto;
    column-gap: 8px;
    font-size: 12px;
    padding-block: 6px;
  }

  .rule { grid-area: 1 / 3; }
  .value { grid-area: 2 / 2 / 3 / 4; }
}

@media (prefers-reduced-motion: no-preference) {
  .field svg { transition: color 180ms, fill 180ms; }
  .field path { transition: stroke-dashoffset 220ms var(--d-ease); }
  .ink { position: relative; }
  .ink::after {
    content: '';
    position: absolute;
    inset: 2px -2px;
    border-radius: 3px;
    background: var(--d-signal-bright);
    transform-origin: right;
    animation: uncover 340ms var(--d-ease) both;
  }
}

@keyframes uncover {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
</style>
