<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { previewSectionHref } from '~/utils/preview'

const content = useDocsContent().value
const { preview, open, close, leave, keep, events } = usePagePreview(content.routeBase, path => readDocsPage(content, path))

provide(DOCS_PREVIEW, events)
useEventListener('scroll', close, { passive: true })
</script>

<template>
  <slot />
  <UPopover
    v-if="preview"
    mode="hover"
    :reference="preview.anchor"
    :open
    :content="{ side: 'bottom', align: 'start', sideOffset: 8, collisionPadding: 16 }"
    :ui="{ content: 'd-preview-card w-80 overflow-hidden rounded-(--d-r-lg) bg-[#101013] p-0 shadow-none ring-0 origin-(--reka-popover-content-transform-origin)' }"
    @update:open="!$event && close()"
  >
    <template #content>
      <div @pointerenter="keep" @pointerleave="leave">
        <NuxtLink
          :to="preview.href"
          class="group/head block px-3.5 pt-3 pb-2.5 transition-colors duration-150 hover:bg-white/[0.03]"
          @click="close"
        >
          <p class="flex items-center justify-between gap-2 text-[13.5px] font-medium tracking-[-0.01em] text-highlighted">
            <span class="truncate">{{ preview.title }}</span>
            <span class="flex shrink-0 items-center gap-1.5">
              <span v-if="preview.readingMinutes" class="font-mono text-[11px] font-normal text-dimmed">{{ preview.readingMinutes }}m</span>
              <span aria-hidden="true" class="text-dimmed transition-[translate,color] duration-200 ease-(--d-ease) group-hover/head:translate-x-0.5 group-hover/head:text-(--d-signal-bright)">›</span>
            </span>
          </p>
          <p v-if="preview.description" class="mt-1 line-clamp-2 text-[12.5px]/[1.55] text-muted">
            {{ preview.description }}
          </p>
          <p v-if="preview.excerpt" class="mt-1.5 line-clamp-2 border-l border-(--d-line-strong) pl-2 text-[12px]/[1.5] text-dimmed">
            {{ preview.excerpt }}
          </p>
        </NuxtLink>

        <ul v-if="preview.sections.length" class="flex flex-col gap-0.5 border-t border-white/[0.06] p-1.5 text-[12.5px]">
          <li v-for="section in preview.sections.slice(0, 4)" :key="section.id">
            <NuxtLink
              :to="previewSectionHref(preview.href, section.id)"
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
              :to="preview.href"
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
</template>
