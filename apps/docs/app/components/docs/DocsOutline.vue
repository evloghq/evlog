<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import type { TocLink } from '~/composables/useDocsPage'

const props = defineProps<{ links: TocLink[], title: string }>()
const reading = useDocsReading()
const index = computed(() => props.links.findIndex(link => link.id === reading.value))
const narrow = useMediaQuery('(max-width: 1023px)')
const compact = useMediaQuery('(max-width: 1279px)')
const open = ref(false)
const list = useTemplateRef<HTMLElement>('list')
let destination: HTMLElement | undefined

watch([compact, narrow], () => {
  open.value = false
})

function focusSection(event: Event) {
  const current = list.value?.querySelector<HTMLElement>('[aria-current]')
  if (!current) return
  event.preventDefault()
  current.focus({ preventScroll: true })
}

function move(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const links = [...list.value!.querySelectorAll('a')]
  const at = links.findIndex(link => link === event.target)
  const next: Record<string, number> = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: links.length - 1 }
  const index = next[event.key]
  if (index === undefined) return
  event.preventDefault()
  links[index]?.focus()
}

function jump(target: HTMLElement) {
  destination = target
  open.value = false
}

// Escape returns to the trigger. Choosing a section continues tabbing from its heading instead.
function afterClose(event: Event) {
  if (!destination) return
  event.preventDefault()
  destination.querySelector('a')?.focus({ preventScroll: true })
  destination = undefined
}
</script>

<template>
  <Teleport v-if="compact" to="#docs-mobile-actions" :disabled="!narrow">
    <UPopover
      v-model:open="open"
      :content="{ align: 'end', collisionPadding: 12, sideOffset: 8, onOpenAutoFocus: focusSection, onCloseAutoFocus: afterClose }"
      :ui="{ content: 'd-preview-card z-50 flex max-h-(--reka-popover-content-available-height) w-[min(17.5rem,calc(100vw-2rem))] flex-col rounded-(--d-r-lg) bg-[#101013] shadow-none ring-0' }"
    >
      <button
        type="button"
        aria-label="On this page"
        title="On this page"
        class="flex h-9 max-w-[11rem] items-center justify-center gap-1.5 rounded-(--d-r-md) px-2 text-muted transition-colors duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted data-[state=open]:bg-(--d-raised-strong) data-[state=open]:text-highlighted lg:h-7 lg:max-w-[14rem] lg:px-2"
      >
        <svg
          viewBox="0 0 18 18"
          class="size-[17px] shrink-0 lg:size-4"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-width="1.4"
          aria-hidden="true"
        >
          <path d="M5.5 3h10M5.5 7h7M5.5 11h10M5.5 15h6" />
          <path
            d="M2 3h.1"
            stroke-width="2.6"
            class="text-(--d-signal-text) motion-safe:transition-[transform,opacity] motion-safe:duration-300 motion-safe:ease-(--d-ease)"
            :style="{ transform: `translateY(${Math.max(0, index) * 12 / Math.max(1, links.length - 1)}px)`, opacity: index < 0 ? 0 : 1 }"
          />
        </svg>
        <span v-if="index >= 0" class="truncate text-[12px] text-default sm:max-w-[9rem] lg:hidden">{{ links[index]?.text }}</span>
        <span v-if="index >= 0" class="shrink-0 font-mono text-[11px] text-dimmed tabular-nums lg:hidden">{{ index + 1 }}/{{ links.length }}</span>
        <span class="hidden truncate lg:inline">{{ index >= 0 ? links[index]?.text : 'On this page' }}</span>
        <span v-if="index >= 0" class="hidden shrink-0 font-mono text-[11px] text-dimmed tabular-nums lg:inline">{{ index + 1 }}/{{ links.length }}</span>
      </button>

      <template #content>
        <div class="flex h-9 shrink-0 items-center gap-2 px-3 text-[13px]/4 font-medium text-highlighted shadow-[inset_0_-1px_var(--d-line)]">
          <span class="truncate">{{ title }}</span>
          <span v-if="index >= 0" class="ml-auto font-mono text-[11px]/4 font-normal whitespace-nowrap text-dimmed">{{ index + 1 }} / {{ links.length }}</span>
        </div>
        <div ref="list" class="d-scroll max-h-[min(50dvh,21rem)] scroll-py-8 px-3 py-1.5" @keydown="move">
          <DocsToc :links class="text-[13px]/5 [&_a]:rounded-(--d-r-sm) [&_a]:py-1.5 [&_a]:hover:bg-(--d-raised-strong) [&_a]:focus-visible:bg-(--d-raised-strong) pointer-coarse:[&_a]:py-2" @navigate="jump" />
        </div>
      </template>
    </UPopover>
  </Teleport>
</template>
