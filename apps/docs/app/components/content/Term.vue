<script setup lang="ts">
const props = defineProps<{
  /** Key in the glossary, e.g. `wide-event`. */
  of: GlossaryKey
}>()

const content = useDocsContent()
const entry = computed(() => glossary[props.of])
const href = computed(() => entry.value ? prefixLink(entry.value.to, content.value.routeBase) : undefined)
const open = ref(false)
</script>

<template>
  <UPopover
    v-if="entry && href"
    v-model:open="open"
    mode="hover"
    :open-delay="150"
    :close-delay="120"
    :content="{ side: 'top', align: 'start', sideOffset: 8, collisionPadding: 16 }"
    :ui="{ content: 'd-preview-card w-72 overflow-hidden rounded-(--d-r-lg) bg-[#101013] p-0 shadow-none ring-0 origin-(--reka-popover-content-transform-origin)' }"
  >
    <NuxtLink
      :to="href"
      class="text-inherit underline decoration-[#4a4a52] decoration-dotted decoration-1 underline-offset-[5px] transition-[text-decoration-color] duration-150 hover:decoration-(--d-signal-bright)"
    >
      <slot />
    </NuxtLink>

    <template #content>
      <div class="px-3.5 pt-3 pb-2.5 text-[12.5px]/[1.55]">
        <p class="text-[13.5px] font-medium tracking-[-0.01em] text-highlighted">
          {{ entry.term }}
        </p>
        <p class="mt-1 text-muted">
          {{ entry.text }}
        </p>
      </div>
      <NuxtLink
        :to="href"
        class="group/term flex items-center justify-between border-t border-white/[0.06] px-3.5 py-2 text-[12px] transition-colors duration-150 hover:bg-white/[0.03]"
        @click="open = false"
      >
        <code class="font-mono text-[11.5px] text-default transition-colors duration-150 group-hover/term:text-highlighted">{{ entry.code }}</code>
        <span class="inline-flex items-center gap-1 text-dimmed transition-colors duration-150 group-hover/term:text-highlighted">
          Read more
          <span aria-hidden="true" class="transition-[translate,color] duration-200 ease-(--d-ease) group-hover/term:translate-x-0.5 group-hover/term:text-(--d-signal-bright)">›</span>
        </span>
      </NuxtLink>
    </template>
  </UPopover>
  <span v-else><slot /></span>
</template>
