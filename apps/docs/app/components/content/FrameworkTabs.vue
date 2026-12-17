<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { VNode } from 'vue'
import { changedLineIndices, ensureCodeLines } from '../../utils/codeLink'
import { frameworks, resolveFramework } from '../../utils/frameworks'
import type { Framework } from '../../utils/frameworks'

interface Tab {
  key: string
  label: string
  path?: string
  framework?: Framework
  component: VNode
}

interface FrameworkTabsSlots {
  default?: () => VNode[]
}

const slots = defineSlots<FrameworkTabsSlots>()

function flatten(node: VNode): VNode[] {
  if (typeof node.type === 'symbol') {
    return ((node.children as VNode[] | null) ?? []).flatMap(flatten)
  }
  return [node]
}

// Comark replaces the slot when the document changes. Measuring the panel or
// opening the picker doesn't change the fences.
const fences = shallowRef(slots.default)
onBeforeUpdate(() => {
  fences.value = slots.default
})

const items = computed<Tab[]>(() => {
  return (fences.value?.() ?? []).flatMap(flatten).map((node, index) => {
    const label = String(node.props?.filename ?? node.props?.label ?? index)
    // The fence meta carries the file path: ```ts [Nuxt] server/plugins/evlog.ts
    const path = node.props?.meta || undefined
    const framework = resolveFramework(label)
    return { key: framework?.id ?? `tab-${index}`, label, path, framework, component: node }
  })
})

// Prerender and hydrate every tab so the cookie script can select one before first paint.
// Subsequent navigations already know the choice and need only one highlighted example.
const prerendered = import.meta.server || useNuxtApp().isHydrating
const STANDALONE = 'standalone'
const hide = (selector: string) => `${selector}{display:none}`
const css = prerendered && [
  hide('html:not([data-framework]) .framework-tabs [data-tab]:not([data-first])'),
  ...frameworks.flatMap(({ id }) => {
    const own = `[data-tab="${id}"]`
    const group = `html[data-framework="${id}"] .framework-tabs`
    return [
      hide(`${group}:has(${own}) [data-tab]:not(${own})`),
      // A Standalone tab is `initLogger` config, shared by every integration.
      hide(`${group}:not(:has(${own})):has([data-tab="${STANDALONE}"]) [data-tab]:not([data-tab="${STANDALONE}"])`),
      hide(`${group}:not(:has(${own})):not(:has([data-tab="${STANDALONE}"])) [data-tab]:not([data-first])`),
      `${group}:not(:has(${own})):not(:has([data-tab="${STANDALONE}"])) [data-missing="${id}"]{display:inline}`,
    ]
  }),
].join('\n')
if (css) useHead({ style: [{ key: 'framework-tabs', innerHTML: css }] })

provide(DOCS_CODE_GROUP, true)

const body = useTemplateRef<HTMLElement>('body')
const copySource = () => {
  const pre = [...(body.value?.querySelectorAll<HTMLElement>(':scope > [data-tab]') ?? [])]
    .find(el => el.offsetParent !== null)
    ?.querySelector('pre')
  if (!pre) return ''
  const lines = pre.querySelectorAll<HTMLElement>(':scope > code > .line, :scope > .line')
  if (lines.length) return [...lines].map(el => el.textContent === ' ' ? '' : (el.textContent ?? '')).join('\n')
  return pre.textContent ?? ''
}

const { choice, choose } = useFrameworkChoice('example')
if (!prerendered) choice.value ??= document.documentElement.dataset.framework
const picker = menuActivation()
const activated = ref(prerendered)
const header = useTemplateRef('header')
const loadPicker = () => import('@nuxt/ui/components/SelectMenu.vue')
const opening = ref(false)
async function activatePicker() {
  // Keep the trigger focusable while the menu downloads. Tab and Escape can
  // still cancel the request to open it.
  opening.value = true
  try {
    await loadPicker()
    if (opening.value) activated.value = true
  } finally {
    opening.value = false
  }
}

function openPicker() {
  if (prerendered) return picker.hydrated()
  // The menu restores focus to the element that opened it, not the temporary trigger.
  const trigger = header.value!.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')!
  trigger.focus({ preventScroll: true })
  trigger.click()
}

const triggerClass = 'h-7 ps-2 pe-7 text-[12.5px]/5 md:text-[12.5px]/5 font-normal shrink-0 rounded-[8px] text-muted hover:text-highlighted hover:bg-(--d-raised-strong) transition-[color,background-color,transform] duration-150 active:scale-[0.97]'

// A tab naming no framework ("Any frontend") can be viewed here without
// becoming the site-wide choice. Inline styles only exist once it is picked,
// so the server and the first client render agree.
const local = ref<number>()
watch(choice, () => {
  local.value = undefined
})
// Frameworks need different amounts of code; the block changes height in one movement instead of jumping.
const height = ref<number>()
const page = inject(DOCS_PAGE, undefined)
useResizeObserver(() => page && !page.complete.value ? null : body.value, ([entry]) => {
  height.value = entry?.borderBoxSize[0]?.blockSize
})

function view(index: number, display: string) {
  if (!prerendered || local.value === undefined) return
  return { display: local.value === index ? display : 'none' }
}

const tabKeys = computed(() => items.value.map(tab => tab.key))
const options = computed(() => items.value.map((tab, index) => ({
  label: tab.framework?.label ?? tab.label,
  icon: tab.framework?.icon,
  value: String(index),
})))

const selected = computed({
  get: () => {
    if (local.value !== undefined) return String(local.value)
    if (prerendered && !choice.value) return '0'
    const index = items.value.findIndex(t => t.framework?.id === choice.value)
    if (index !== -1) return String(index)
    const standalone = choice.value ? items.value.findIndex(t => t.framework?.id === STANDALONE) : -1
    return String(standalone === -1 ? 0 : standalone)
  },
  set: (value: string) => {
    const index = Number(value)
    const framework = items.value[index]?.framework
    if (framework) {
      choose(framework.id)
      local.value = undefined
    } else {
      if (local.value !== index) trackEvent('example_tab_changed', { source: 'framework', section: articleSection(body.value), tab: index + 1 })
      local.value = index
    }
  },
})

const visible = computed(() => prerendered ? items.value : items.value.filter((_, index) => String(index) === selected.value))
const missing = computed(() => {
  if (prerendered) return frameworks
  if (!choice.value || tabKeys.value.includes(choice.value) || tabKeys.value.includes(STANDALONE)) return []
  return frameworks.filter(framework => framework.id === choice.value)
})

// When the reader switches frameworks, briefly spotlight only the lines that differ from the previous framework.
let prevLines: string[] = []
let clearDiffTimer: ReturnType<typeof setTimeout> | undefined

function readVisibleLines() {
  const activeTab = [...(body.value?.querySelectorAll<HTMLElement>(':scope > [data-tab]') ?? [])]
    .find(el => el.offsetParent !== null)
  const pre = activeTab?.querySelector<HTMLElement>('pre')
  if (!pre) return { lineEls: [] as HTMLElement[], texts: [] as string[] }
  const lineEls = ensureCodeLines(pre)
  return { lineEls, texts: lineEls.map(el => el.textContent ?? '') }
}

onMounted(() => {
  prevLines = readVisibleLines().texts
  // Ensure the global framework choice is synced once mounted so switching frameworks diffs cleanly.
  if (!choice.value && document.documentElement.dataset.framework) {
    choice.value = document.documentElement.dataset.framework
  }
})

onBeforeUnmount(() => {
  clearTimeout(clearDiffTimer)
})

watch(selected, (_next, prev) => {
  if (prev === undefined || !import.meta.client) return
  const snapshot = prevLines
  nextTick(() => {
    const { lineEls, texts } = readVisibleLines()
    prevLines = texts
    if (!snapshot.length || !lineEls.length) return
    const changed = new Set(changedLineIndices(snapshot, texts))
    if (!changed.size || changed.size === lineEls.length) return
    clearTimeout(clearDiffTimer)
    lineEls.forEach((el, i) => {
      if (changed.has(i)) el.dataset.fwDiff = 'true'
      else delete el.dataset.fwDiff
    })
    clearDiffTimer = setTimeout(() => {
      lineEls.forEach(el => delete el.dataset.fwDiff)
    }, 1500)
  })
})
</script>

<template>
  <div class="framework-tabs d-block my-7 overflow-hidden rounded-(--d-r-lg) bg-(--d-raised)" data-section="framework-tabs">
    <div ref="header" class="flex h-10 items-center gap-2 border-b border-(--d-line) pr-1.5 pl-3.5" v-on="prerendered ? picker.events : {}">
      <template v-for="(tab, index) in visible" :key="tab.key">
        <span
          v-if="tab.path"
          :data-tab="tab.key"
          :data-first="index === 0 || undefined"
          :style="view(index, 'flex')"
          class="flex min-w-0 items-center gap-1.5"
        >
          <DocsFilename :name="tab.path" show-icon class="min-w-0 font-mono text-[12.5px] text-muted" />
        </span>
      </template>
      <span
        v-for="framework in missing"
        :key="framework.id"
        :data-missing="framework.id"
        class="truncate text-xs text-dimmed"
        :class="{ hidden: prerendered }"
      >No {{ framework.label }} example here</span>
      <!-- A height measurement updates this block. Patching the picker would hydrate it before interaction. -->
      <LazyUSelectMenu
        v-if="activated"
        v-model="selected"
        v-memo="[selected, local, ...tabKeys]"
        hydrate-on-interaction
        :items="options"
        value-key="value"
        :search-input="false"
        color="neutral"
        variant="ghost"
        size="sm"
        aria-label="Framework"
        class="ml-auto"
        :content="{ align: 'end', sideOffset: 6 }"
        :ui="{ base: triggerClass, trailingIcon: 'size-3.5 text-dimmed', content: 'd-float min-w-52 rounded-(--d-r-lg) bg-[#101013] shadow-none ring-0', viewport: 'd-scroll', item: 'rounded-[6px] text-[13px]', itemLeadingIcon: 'text-default' }"
        @hydrated="openPicker"
        @update:open="$event && trackEvent('framework_picker_opened', { source: 'example' })"
      >
        <span
          v-for="(tab, index) in visible"
          :key="tab.key"
          :data-tab="tab.key"
          :data-first="index === 0 || undefined"
          :style="view(index, 'inline-flex')"
          class="inline-flex items-center gap-1.5 truncate"
        >
          <UIcon v-if="tab.framework?.icon" :name="tab.framework.icon" class="size-3.5 shrink-0" aria-hidden="true" />
          {{ tab.framework?.label ?? tab.label }}
        </span>
      </LazyUSelectMenu>
      <button
        v-else
        type="button"
        aria-label="Framework"
        aria-haspopup="listbox"
        aria-expanded="false"
        :aria-busy="opening"
        class="relative ml-auto inline-flex items-center gap-1.5"
        :class="triggerClass"
        @pointerenter="loadPicker"
        @focus="loadPicker"
        @click="activatePicker"
        @keydown.down.up.prevent="activatePicker"
        @keydown.esc="opening = false"
        @blur="opening = false"
      >
        <UIcon v-if="options[Number(selected)]?.icon" :name="options[Number(selected)]!.icon!" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ options[Number(selected)]?.label }}
        <svg viewBox="0 0 24 24" class="absolute end-2.5 size-3.5 text-dimmed" fill="none" aria-hidden="true">
          <path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <DocsCodeActions
        :key="selected"
        :target="body"
        :source="copySource"
        :language="items[Number(selected)]?.component.props?.language"
        :framework="items[Number(selected)]?.framework?.id"
      />
    </div>

    <div class="d-resize" :style="{ height: height ? `${height}px` : undefined }">
      <div ref="body" v-memo="[visible, local]">
        <div
          v-for="(tab, index) in visible"
          :key="tab.key"
          :data-tab="tab.key"
          :data-first="index === 0 || undefined"
          :style="view(index, 'block')"
        >
          <component :is="tab.component" hide-header tabindex="-1" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.framework-tabs :deep(.line[data-fw-diff='true']) {
  margin-inline: -1rem;
  padding-inline: 1rem;
  border-left: 2px solid var(--d-signal-text);
  background: color-mix(in srgb, var(--d-signal) 11%, transparent);
}

@media (prefers-reduced-motion: no-preference) {
  .framework-tabs :deep(.line[data-fw-diff='true']) {
    animation: fw-diff-flash 1500ms var(--d-ease) both;
  }
}

@keyframes fw-diff-flash {
  0% {
    background: color-mix(in srgb, var(--d-signal) 18%, transparent);
    border-left-color: var(--d-signal-bright);
  }
  70% {
    background: color-mix(in srgb, var(--d-signal) 10%, transparent);
    border-left-color: var(--d-signal-text);
  }
  100% {
    background: transparent;
    border-left-color: transparent;
  }
}
</style>
