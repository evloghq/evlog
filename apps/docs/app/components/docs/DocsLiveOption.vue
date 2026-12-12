<script setup lang="ts">
import DocsCopyButton from './DocsCopyButton.vue'

const props = defineProps<{ option: string, changed: boolean, highlight?: string }>()
defineEmits<{ reset: [] }>()

const code = useTemplateRef<HTMLElement>('code')
const tokens = computed(() => props.option.split(/('[^']+'|\w+: \d+|true)/))

// Only pan the snippet. scrollIntoView would also move the slider under the reader's finger.
watch([() => props.highlight, () => props.option], () => {
  const line = code.value!
  const token = line.querySelector<HTMLElement>('[data-current]')
  if (line.scrollWidth > line.clientWidth) {
    line.scrollTo({ left: token ? token.offsetLeft - (line.clientWidth - token.offsetWidth) / 2 : 0 })
  }
}, { flush: 'post' })
</script>

<template>
  <div class="live-option flex gap-1 border-t border-(--d-line) bg-(--ui-bg) pr-2 pl-4" :class="option.includes('\n') ? 'multiline @container relative py-2' : 'h-12 items-center'">
    <code ref="code" class="d-scroll-x relative mr-auto min-w-0 py-1 font-mono text-xs/5 whitespace-pre text-default motion-safe:scroll-smooth" aria-label="Paste into defineEvlog"><span
      v-for="(part, index) in tokens"
      :key="index"
      :data-current="part.startsWith(`${highlight}: `) || part === `'${highlight}'` || undefined"
      :class="index % 2 ? part.startsWith(`'`) ? 'text-(--d-out-ok)' : 'text-(--d-out-key)' : undefined"
    >{{ part }}</span></code>
    <div class="actions flex shrink-0 gap-1">
      <button
        type="button"
        class="group/reset grid size-7 place-items-center rounded-(--d-r-md) text-dimmed transition-colors enabled:hover:bg-(--d-raised-strong) enabled:hover:text-highlighted disabled:opacity-30"
        :disabled="!changed"
        aria-label="Reset option"
        title="Reset option"
        @click="$emit('reset')"
      >
        <UIcon name="i-lucide-rotate-ccw" class="size-3.5 motion-safe:transition-transform motion-safe:group-enabled-hover/reset:-rotate-45" />
      </button>
      <DocsCopyButton :key="option" :source="() => option" label="Copy option" compact />
    </div>
  </div>
</template>

<style scoped>
.multiline .actions { position: absolute; right: 8px; }
.multiline code { min-height: 88px; white-space: pre-wrap; }
.multiline code span:nth-child(even) { white-space: pre; }

@container (width < 35rem) {
  .multiline code { min-height: 108px; }
}
@container (width < 21rem) {
  .multiline code { min-height: 128px; }
}

code span {
  border-radius: 2px;
  transition: background-color 180ms, box-shadow 180ms, color 180ms;
}

code [data-current] {
  color: var(--ui-text-highlighted);
  background: color-mix(in srgb, var(--d-signal) 22%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--d-signal) 22%, transparent);
}
</style>
