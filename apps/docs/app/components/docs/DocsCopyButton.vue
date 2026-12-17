<script setup lang="ts">
import { playCopySheen, stopCopySheen } from '../../utils/copy-sheen'

const props = withDefaults(defineProps<{
  /** Returns the text to copy, read at click time. */
  source:() => string | Promise<string>
  /** What the button copies, e.g. `Copy page`. */
  label?: string
  compact?: boolean
}>(), { label: 'Copy' })

const emit = defineEmits<{ copied: [] }>()
const { copy, copied } = useDocsClipboard()
const button = useTemplateRef<HTMLButtonElement>('button')

let pulsedBlock: HTMLElement | undefined

async function run() {
  const value = await props.source()
  if (!await copy(value)) return
  emit('copied')
  const block = button.value?.closest<HTMLElement>('.d-block')
  if (block) {
    pulsedBlock = block
    playCopySheen(block, button.value ?? undefined)
  }
}

onBeforeUnmount(() => {
  if (pulsedBlock) stopCopySheen(pulsedBlock)
})
</script>

<template>
  <button
    ref="button"
    type="button"
    class="group/copy relative inline-flex h-7 items-center rounded-(--d-r-md) px-2 text-[12.5px] transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.96]"
    :class="copied
      ? 'bg-(--d-raised-strong) text-highlighted ring-1 ring-(--d-line-strong) ring-inset'
      : 'text-dimmed hover:bg-(--d-raised-strong) hover:text-highlighted'"
    :data-copied="copied || undefined"
    :aria-label="copied ? 'Copied' : props.label"
    :title="compact ? props.label : undefined"
    @click="run"
  >
    <span class="d-stack items-center" aria-hidden="true">
      <span class="d-copy-state d-copy-idle inline-flex items-center gap-1.5" :data-on="!copied">
        <svg viewBox="0 0 12 12" class="size-3 shrink-0 opacity-65 transition-opacity duration-150 group-hover/copy:opacity-100" fill="none">
          <rect
            x="4"
            y="4"
            width="6.25"
            height="6.25"
            rx="1.25"
            stroke="currentColor"
            stroke-width="1.25"
          />
          <path d="M8 2.5A1.25 1.25 0 0 0 6.75 1.25h-4.5A1.25 1.25 0 0 0 1 2.5v4.5A1.25 1.25 0 0 0 2.25 8.25" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
        </svg>
        <span :class="{ 'hidden sm:inline': compact }">{{ props.label }}</span>
      </span>
      <span class="d-copy-state d-copy-done inline-flex items-center gap-1.5 text-highlighted" :data-on="copied">
        <svg viewBox="0 0 12 12" class="size-3 shrink-0 text-(--d-out-ok)" fill="none">
          <path
            d="M2.5 6.4 4.9 8.7 9.5 3.6"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
            class="d-check"
            :data-on="copied"
          />
        </svg>
        <span :class="{ 'hidden sm:inline': compact }">Copied</span>
      </span>
    </span>
  </button>
</template>

<style scoped>
.d-copy-state {
  justify-self: center;
  transition: opacity 180ms var(--d-ease), filter 180ms var(--d-ease), transform 180ms var(--d-ease);
}

.d-copy-idle[data-on='false'] {
  opacity: 0;
  filter: blur(2px);
  transform: translateY(-4px) scale(0.96);
}

.d-copy-done[data-on='false'] {
  opacity: 0;
  filter: blur(2px);
  transform: translateY(4px) scale(0.96);
}

@media (prefers-reduced-motion: reduce) {
  .d-copy-idle[data-on='false'],
  .d-copy-done[data-on='false'] {
    filter: none;
    transform: none;
  }
}
</style>
