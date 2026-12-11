<script setup lang="ts">
import { previewSectionHref } from '~/utils/preview'

const props = defineProps<{ href?: string, target?: string }>()
const external = computed(() => /^https?:\/\//.test(props.href ?? ''))

const { target: page, preview, load } = usePagePreview(() => props.href)
const hovered = ref(false)

function onOpen(value: boolean) {
  hovered.value = value
  if (value) load()
}

function close() {
  hovered.value = false
}

const linkClass = 'text-highlighted underline decoration-(--d-line-strong) decoration-1 underline-offset-[5px] transition-[text-decoration-color] duration-150 hover:decoration-(--d-signal-bright)'
</script>

<template>
  <UPopover
    v-if="page"
    mode="hover"
    :open="hovered && Boolean(preview)"
    :open-delay="160"
    :close-delay="120"
    :content="{ side: 'bottom', align: 'start', sideOffset: 8, collisionPadding: 16 }"
    :ui="{ content: 'd-preview-card w-80 overflow-hidden rounded-(--d-r-lg) bg-[#101013] p-0 shadow-none ring-0 origin-(--reka-popover-content-transform-origin)' }"
    @update:open="onOpen"
  >
    <NuxtLink :to="props.href" :class="linkClass" @pointerenter="load" @focus="load">
      <slot />
    </NuxtLink>

    <template #content>
      <div v-if="preview">
        <NuxtLink
          :to="props.href"
          class="group/head block px-3.5 pt-3 pb-2.5 transition-colors duration-150 hover:bg-white/[0.03]"
          @click="close"
        >
          <p class="flex items-center justify-between gap-2 text-[13.5px] font-medium tracking-[-0.01em] text-highlighted">
            <span class="truncate">{{ preview.title }}</span>
            <span aria-hidden="true" class="shrink-0 text-dimmed transition-[translate,color] duration-200 ease-(--d-ease) group-hover/head:translate-x-0.5 group-hover/head:text-(--d-signal-bright)">›</span>
          </p>
          <p v-if="preview.description" class="mt-1 line-clamp-2 text-[12.5px]/[1.55] text-muted">
            {{ preview.description }}
          </p>
        </NuxtLink>

        <ul v-if="preview.sections.length" class="flex flex-col gap-0.5 border-t border-white/[0.06] p-1.5 text-[12.5px]">
          <li v-for="section in preview.sections.slice(0, 4)" :key="section.id">
            <NuxtLink
              :to="previewSectionHref(props.href, section.id)"
              class="group/sec flex items-center gap-2 rounded-(--d-r-md) px-2 py-1 text-muted transition-colors duration-150 hover:bg-white/[0.045] hover:text-highlighted"
              @click="close"
            >
              <span aria-hidden="true" class="font-mono text-[11px] text-dimmed/60 transition-colors duration-150 group-hover/sec:text-(--d-signal-bright)">#</span>
              <span class="min-w-0 flex-1 truncate">{{ section.text }}</span>
              <span aria-hidden="true" class="-translate-x-1 text-dimmed opacity-0 transition-[opacity,translate] duration-200 ease-(--d-ease) group-hover/sec:translate-x-0 group-hover/sec:opacity-100">›</span>
            </NuxtLink>
          </li>
          <li v-if="preview.sections.length > 4">
            <NuxtLink
              :to="props.href"
              class="block rounded-(--d-r-md) px-2 py-1 text-[12px] text-dimmed/75 transition-colors duration-150 hover:text-muted"
              @click="close"
            >
              + {{ preview.sections.length - 4 }} more {{ preview.sections.length - 4 === 1 ? 'section' : 'sections' }}
            </NuxtLink>
          </li>
        </ul>
      </div>
    </template>
  </UPopover>

  <NuxtLink
    v-else
    :to="props.href"
    :target="props.target ?? (external ? '_blank' : undefined)"
    :class="linkClass"
  >
    <slot />
  </NuxtLink>
</template>
