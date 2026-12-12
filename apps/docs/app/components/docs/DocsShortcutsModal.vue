<script setup lang="ts">
const open = useShortcutsModal()
const focus = useFocusReading()

const groups = computed(() => {
  const byGroup = new Map<string, Array<{ keys: readonly string[], label: string }>>()
  for (const item of KEYBOARD_SHORTCUTS) {
    const list = byGroup.get(item.group) ?? []
    list.push({ keys: item.keys, label: item.label })
    byGroup.set(item.group, list)
  }
  return [...byGroup.entries()].map(([name, items]) => ({ name, items }))
})
</script>

<template>
  <UModal
    v-model:open="open"
    title="Keyboard shortcuts"
    description="Navigate guides, sections, and reading modes from the keyboard."
    :ui="{
      content: 'd-float w-[min(26rem,calc(100vw-2rem))] rounded-(--d-r-lg) bg-[#101013] shadow-none ring-0 divide-y divide-(--d-line)',
      header: 'flex items-center justify-between px-4 py-3',
      title: 'text-[14px] font-medium text-highlighted',
      description: 'sr-only',
      body: 'p-4',
      footer: 'flex items-center justify-between px-4 py-2.5 text-[12px] text-dimmed',
    }"
  >
    <template #body>
      <div class="flex flex-col gap-5">
        <div v-for="group in groups" :key="group.name">
          <p class="mb-2 text-[12px] font-medium text-dimmed">
            {{ group.name }}
          </p>
          <ul class="divide-y divide-(--d-line)">
            <li
              v-for="item in group.items"
              :key="item.label"
              class="flex items-center justify-between gap-4 py-2 text-[13px] text-default"
            >
              <span>{{ item.label }}</span>
              <span class="flex shrink-0 items-center gap-1">
                <kbd
                  v-for="key in item.keys"
                  :key
                  class="grid h-5 min-w-5 place-items-center rounded-(--d-r-sm) bg-(--d-raised) px-1.5 font-mono text-[11px] text-highlighted ring-1 ring-(--d-line-strong) ring-inset"
                >{{ key }}</kbd>
              </span>
            </li>
          </ul>
        </div>
      </div>
    </template>
    <template #footer>
      <span>Focus mode is {{ focus ? 'on' : 'off' }}</span>
      <button
        type="button"
        class="rounded-(--d-r-md) px-2 py-1 text-muted transition-colors hover:bg-(--d-raised-strong) hover:text-highlighted"
        @click="focus = !focus"
      >
        {{ focus ? 'Exit focus' : 'Enter focus' }}
      </button>
    </template>
  </UModal>
</template>
