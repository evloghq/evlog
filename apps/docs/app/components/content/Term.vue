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
    :ui="{ content: 'd-preview-card w-72 overflow-hidden rounded-[12px] border border-[#2a2a30] bg-[#111114] p-0 ring-0 origin-(--reka-popover-content-transform-origin)' }"
  >
    <NuxtLink
      :to="href"
      class="text-inherit underline decoration-[#4a4a52] decoration-dotted decoration-1 underline-offset-[5px] transition-[text-decoration-color] duration-150 hover:decoration-(--d-signal-bright)"
    >
      <slot />
    </NuxtLink>

    <template #content>
      <div class="px-4 pt-3.5 pb-3 text-[13px]/[1.55]">
        <p class="text-[13.5px] font-medium text-[#f0f0f2]">
          {{ entry.term }}
        </p>
        <p class="mt-1 text-[#a3a3ad]">
          {{ entry.text }}
        </p>
      </div>
      <NuxtLink
        :to="href"
        class="group/term flex items-center justify-between border-t border-[#1c1c20] px-4 py-2.5 text-[12.5px] transition-colors duration-150 hover:bg-(--d-raised-strong)"
        @click="open = false"
      >
        <code class="font-mono text-[12px] text-[#d4d4d9] transition-colors duration-150 group-hover/term:text-highlighted">{{ entry.code }}</code>
        <span class="inline-flex items-center gap-1 text-[#6b6b74] transition-colors duration-150 group-hover/term:text-highlighted">
          Read more
          <span aria-hidden="true" class="transition-[translate,color] duration-200 ease-(--d-ease) group-hover/term:translate-x-0.5 group-hover/term:text-(--d-signal-bright)">›</span>
        </span>
      </NuxtLink>
    </template>
  </UPopover>
  <span v-else><slot /></span>
</template>
