<script setup lang="ts">
const { open } = useContentSearch()
const pressed = ref(false)
let pressTimer: ReturnType<typeof setTimeout> | undefined

function onKeyDown(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
  pressed.value = true
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => {
    pressed.value = false
  }, 180)
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  clearTimeout(pressTimer)
})
</script>

<template>
  <button
    type="button"
    class="group/search flex h-9 w-full items-center gap-2.5 rounded-(--d-r-md) border border-(--d-line) px-[9px] text-[13.5px] text-dimmed transition-[color,border-color,background-color] duration-150 hover:border-(--d-line-strong) hover:text-muted"
    @click="open = true"
  >
    <svg viewBox="0 0 16 16" class="size-3.5 shrink-0" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" stroke-width="1.4" />
      <path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
    </svg>
    <span class="flex-1 text-left">Search</span>
    <kbd class="flex gap-0.5 font-sans text-[11px] text-dimmed">
      <span
        class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 ring-1 ring-inset transition-[translate,color,background-color,box-shadow] duration-150 ease-(--d-ease) group-active/search:translate-y-px motion-reduce:transition-none"
        :class="pressed
          ? 'translate-y-px bg-(--d-raised-strong) text-highlighted ring-(--d-line-strong)'
          : 'ring-(--d-line) group-hover/search:text-muted group-hover/search:ring-(--d-line-strong)'"
      >⌘</span>
      <span
        class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 ring-1 ring-inset transition-[translate,color,background-color,box-shadow] duration-150 ease-(--d-ease) group-active/search:translate-y-px motion-reduce:transition-none"
        :class="pressed
          ? 'translate-y-px bg-(--d-raised-strong) text-highlighted ring-(--d-line-strong)'
          : 'ring-(--d-line) group-hover/search:text-muted group-hover/search:ring-(--d-line-strong)'"
      >K</span>
    </kbd>
  </button>
</template>
