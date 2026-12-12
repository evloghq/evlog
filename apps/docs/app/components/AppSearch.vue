<script setup lang="ts">
import type { NavigationItem } from 'comark-content'
import { matchingSections } from '~/utils/toc'

const props = defineProps<{
  navigation: NavigationItem[]
}>()

// UContentSearch preloads the command palette on mount. Hand it the shortcut on first
// intent and keep it mounted for the close animation and focus restoration.
const { open } = useContentSearch()
const intent = useSearchIntent()
const activated = computed<boolean>(previous => previous || intent.value || open.value)
const stopShortcut = defineShortcuts({
  meta_k: { usingInput: true, handler: () => open.value = !open.value },
})

const { search, status } = useSearch()
const sections = useDocsSections()
const reading = useDocsReading()
const query = ref('')
const local = computed(() => sections.value.length > 0 && query.value.startsWith('#'))
let destination: HTMLElement | null = null

function changeScope(event: MouseEvent, onPage: boolean) {
  if (onPage !== local.value) query.value = onPage ? `#${query.value}` : query.value.slice(1).trimStart()
  const input = (event.currentTarget as HTMLElement).closest('[role="dialog"]')?.querySelector('input')
  input?.focus()
}

function afterClose(event: Event) {
  if (!destination) return
  event.preventDefault()
  jumpToSection(destination)
  destination.querySelector('a')?.focus({ preventScroll: true })
  destination = null
}

const appConfig = useAppConfig()

interface PageItem {
  label: string
  prefix?: string
  suffix?: string
  to: string
  icon: string
}

/** Leaf pages, flattened; ancestor titles become the `Section > Page` prefix the palette renders. */
function pageItems(items: NavigationItem[], ancestors: string[] = []): PageItem[] {
  return items.flatMap((item) => {
    if (item.children?.length) return pageItems(item.children, [...ancestors, item.title])
    if (!item.path || item.page === false) return []
    return [
      {
        label: item.title,
        prefix: ancestors.length ? `${ancestors.join(' > ')} >` : undefined,
        suffix: item.description,
        to: item.path,
        icon: (item.icon as string | undefined) || appConfig.ui.icons.file,
      }
    ]
  })
}

function browseOnly(query: string, items?: PageItem[]): PageItem[] {
  return query ? [] : (items ?? [])
}

// One group per top-level section, mirroring how `UContentSearch` groups navigation when it can.
const groups = computed(() => {
  if (local.value) {
    return [
      {
        id: 'sections',
        label: 'On this page',
        ignoreFilter: true,
        items: matchingSections(sections.value, query.value).map(({ id, text, position }) => ({
          label: text,
          prefix: String(position).padStart(2, '0'),
          suffix: id === reading.value ? 'Reading' : undefined,
          onSelect: () => {
            destination = document.getElementById(id)
          },
        })),
      }
    ]
  }
  if (props.navigation.some((item) => item.children?.length)) {
    return props.navigation
      .filter((section) => section.children?.length)
      .map((section) => ({
        id: section.path,
        label: section.title,
        items: pageItems(section.children ?? []),
        postFilter: browseOnly,
      }))
      .filter((group) => group.items.length > 0)
  }
  return [{ id: 'docs', items: pageItems(props.navigation), postFilter: browseOnly }]
})
</script>

<template>
  <LazyUContentSearch
    v-if="activated"
    v-model:search-term="query"
    :search="local ? undefined : search"
    :search-delay="local ? 0 : undefined"
    :search-status="status"
    :navigation="local ? [] : navigation"
    :fuse="local ? { resultLimit: sections.length } : undefined"
    :content="{ onCloseAutoFocus: afterClose }"
    :icon="local ? 'i-lucide-list-tree' : 'i-lucide-search'"
    :groups
    :loading="!local && status === 'loading'"
    :class="{ 'd-section-search': local }"
    @vue:mounted="stopShortcut"
  >
    <template #empty>
      <span v-if="local">No matching headings on this page.</span>
      <span v-else-if="status === 'loading'">Loading search…</span>
      <span v-else-if="status === 'error'">Search couldn't load. Clear the search to browse the docs.</span>
      <span v-else>No matching pages.</span>
    </template>
    <template v-if="sections.length" #footer>
      <div class="flex items-center justify-between gap-2 text-xs text-dimmed">
        <div role="group" aria-label="Search scope" class="relative grid grid-cols-2">
          <span aria-hidden="true" class="absolute inset-y-0 left-0 w-1/2 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-(--d-ease)" :class="{ 'translate-x-full': local }" />
          <button type="button" :aria-pressed="!local" class="relative h-8 px-2 hover:text-default aria-pressed:text-highlighted" @click="changeScope($event, false)">
            All docs
          </button>
          <button type="button" :aria-pressed="local" class="relative h-8 px-2 hover:text-default aria-pressed:text-highlighted" @click="changeScope($event, true)">
            <kbd class="mr-1 font-mono" :class="{ 'text-(--d-signal-text)': local }">#</kbd>This page
          </button>
        </div>
        <span class="hidden items-center gap-1 pr-2 sm:flex" aria-hidden="true">
          <UIcon name="i-lucide-arrow-up-down" /> Navigate
          <UIcon name="i-lucide-corner-down-left" class="ml-2" /> {{ local ? 'Jump' : 'Open' }}
        </span>
      </div>
    </template>
  </LazyUContentSearch>
</template>

<style>
.d-section-search [data-slot='itemLabelPrefix'] {
  margin-right: 0.625rem;
  font: 12px var(--font-mono);
  color: var(--ui-text-dimmed);
}

.d-section-search [data-highlighted] [data-slot='itemLabelPrefix'],
.d-section-search [data-slot='itemLabelSuffix'] {
  color: var(--d-signal-text);
}

@media (prefers-reduced-motion: no-preference) {
  .d-section-search [data-slot='group'] {
    animation: d-sections-in 180ms var(--d-ease);
  }
}

@keyframes d-sections-in {
  from { opacity: 0; transform: translateX(6px); }
}
</style>
