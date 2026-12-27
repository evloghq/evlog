<script setup lang="ts">
import type { NavigationItem } from 'comark-content'
import { pageIndex } from '~/utils/navigation'
import { matchingSections } from '~/utils/toc'

const props = defineProps<{
  navigation: NavigationItem[]
  surface: 'landing' | 'now' | 'docs'
}>()
const emit = defineEmits<{ ready: [] }>()

// Keep the palette mounted after first intent for the close animation and focus restoration.
const { open } = useContentSearch()
const intent = useSearchIntent()
const activated = computed<boolean>(previous => previous || intent.value || open.value)

// Preload the command palette chunks once the browser is idle after first paint,
// so the very first Cmd+K or click opens with zero async-chunk wait.
let idleWarm: number | undefined
onMounted(() => {
  if (activated.value) return
  const warm = () => {
    intent.value = true
  }
  if ('requestIdleCallback' in window) {
    idleWarm = window.requestIdleCallback(warm, { timeout: 600 })
  } else {
    idleWarm = window.setTimeout(warm, 300)
  }
})
onBeforeUnmount(() => {
  if (idleWarm === undefined) return
  if ('cancelIdleCallback' in window) window.cancelIdleCallback(idleWarm)
  else clearTimeout(idleWarm)
})

const { search: searchDocs, status } = useSearch()
const sections = useDocsSections()
const reading = useDocsReading()
const history = useReadingHistory()
const focus = useFocusReading()
const shortcutsOpen = useShortcutsModal()
const query = ref('')
const local = computed(() => sections.value.length > 0 && query.value.startsWith('#'))
let destination: HTMLElement | null = null

const pages = computed(() => pageIndex(props.navigation))
const headings = computed(() => matchingSections(sections.value, query.value))
let selection: { outcome: 'page' | 'heading' | 'action', destination?: string } | undefined
let result: number | 'error' | undefined
let request = 0

watch(query, () => {
  request++
  result = undefined
}, { flush: 'sync' })

async function search(...[term, options]: Parameters<typeof searchDocs>) {
  const id = ++request
  const ready = status.value === 'ready'
  try {
    const results = await searchDocs(term, options)
    if (ready && id === request && term === query.value) {
      // The palette drops hits outside the current navigation tree.
      result = results.filter(hit => !props.navigation.length || pages.value.has(hit.id.split('#')[0]!)).length
    }
    return results
  } catch (error) {
    if (id === request && term === query.value) result = 'error'
    throw error
  }
}

// Nuxt UI activates the same option for Enter and click, then closes and clears the term.
function selectResult(event: MouseEvent) {
  const option = (event.target as Element).closest('[role="option"]')
  if (!option) return
  const link = option.closest('a')
  selection = {
    outcome: local.value ? 'heading' : link ? 'page' : 'action',
    destination: link && pages.value.has(link.pathname) ? link.pathname : undefined,
  }
}

watch(open, (visible, previous) => {
  const { surface } = props
  if (visible) {
    selection = undefined
    trackEvent('docs_search_opened', { surface })
  } else if (previous) {
    const scope = local.value ? 'page' : query.value ? 'docs' : 'browse'
    const count = local.value ? headings.value.length : result
    let outcome = 'dismissed'
    if (scope === 'docs' && (status.value === 'error' || count === 'error')) outcome = 'error'
    else if (count === 0) outcome = 'no_results'
    else if (scope === 'docs' && count === undefined) outcome = 'pending'
    trackEvent('docs_search_closed', {
      surface, scope, outcome: selection?.outcome ?? outcome,
      result_count: typeof count === 'number' ? count : undefined,
      destination: selection?.destination,
    })
  }
}, { immediate: true, flush: 'sync' })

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

/** The palette never measures its rows: `min-h-12` for a search result, one line otherwise. */
function rowHeight() {
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  return (query.value && !local.value ? 3 : 2) * rem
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
        items: headings.value.map(({ id, text, position }) => ({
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
  const actionGroup = {
    id: 'actions',
    label: 'Actions',
    items: [
      {
        label: focus.value ? 'Exit focus reading mode' : 'Enter focus reading mode',
        suffix: 'F',
        icon: 'i-lucide-panel-left',
        onSelect: () => {
          focus.value = !focus.value
        },
      },
      {
        label: 'Show keyboard shortcuts',
        suffix: '?',
        icon: 'i-lucide-keyboard',
        onSelect: () => {
          shortcutsOpen.value = true
        },
      },
    ],
    postFilter: browseOnly,
  }

  const recentItems = history.entries.value.slice(0, 4).map(entry => ({
    label: entry.title,
    prefix: entry.section ? `${entry.section} >` : undefined,
    to: entry.path,
    icon: 'i-lucide-history',
  }))

  const recentGroup = recentItems.length
    ? [{ id: 'recent', label: 'Recently visited', items: recentItems, postFilter: browseOnly }]
    : []
  const leadingGroups = props.surface === 'docs' ? [...recentGroup, actionGroup] : recentGroup

  if (props.navigation.some((item) => item.children?.length)) {
    return [
      ...leadingGroups,
      ...props.navigation
        .filter((section) => section.children?.length)
        .map((section) => ({
          id: section.path,
          label: section.title,
          items: pageItems(section.children ?? []),
          postFilter: browseOnly,
        }))
        .filter((group) => group.items.length > 0),
    ]
  }
  return [...leadingGroups, { id: 'docs', items: pageItems(props.navigation), postFilter: browseOnly }]
})
</script>

<template>
  <LazyUContentSearch
    v-if="activated"
    v-model:search-term="query"
    :search="local ? undefined : search"
    :search-delay="local ? 0 : 40"
    :search-status="status"
    :navigation="local ? [] : navigation"
    :fuse="local ? { resultLimit: sections.length } : { resultLimit: 14 }"
    :content="{ onCloseAutoFocus: afterClose, onClickCapture: selectResult }"
    :virtualize="{ estimateSize: rowHeight, overscan: 6 }"
    :ui="query && !local ? { item: 'min-h-12', itemWrapper: 'leading-4.5' } : undefined"
    :unmount-on-hide="false"
    :icon="local ? 'i-lucide-list-tree' : 'i-lucide-search'"
    :groups
    :loading="!local && status === 'loading' && Boolean(query)"
    :class="{ 'ph-no-capture': true, 'd-section-search': local }"
    @vue:mounted="emit('ready')"
  >
    <template #empty>
      <span v-if="local">No matching headings on this page.</span>
      <span v-else-if="status === 'loading'">Indexing docs…</span>
      <span v-else-if="status === 'error'">Search couldn't load. Clear the search to browse the docs.</span>
      <span v-else>No matching pages.</span>
    </template>
    <template v-if="sections.length" #footer>
      <div class="flex items-center justify-between gap-2 text-xs text-dimmed">
        <div role="group" aria-label="Search scope" class="flex">
          <button type="button" :aria-pressed="!local" class="h-10 px-3 transition-colors duration-150 hover:text-default focus-visible:-outline-offset-2 aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted" @click="changeScope($event, false)">
            All docs
          </button>
          <button type="button" :aria-pressed="local" class="h-10 px-3 transition-colors duration-150 hover:text-default focus-visible:-outline-offset-2 aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted" @click="changeScope($event, true)">
            <kbd class="mr-1 font-mono" :class="{ 'text-(--d-signal-text)': local }">#</kbd>This page
          </button>
        </div>
        <div class="hidden items-center gap-3 pr-3 text-[11.5px] sm:flex" aria-hidden="true">
          <span class="inline-flex items-center gap-1">
            <kbd class="grid h-[18px] min-w-[18px] place-items-center bg-(--d-raised) px-1 font-mono text-[10px] shadow-[inset_0_0_0_var(--hair)_var(--d-line)]">↑↓</kbd>
            <span>Navigate</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <kbd class="grid h-[18px] min-w-[18px] place-items-center bg-(--d-raised) px-1 font-mono text-[10px] shadow-[inset_0_0_0_var(--hair)_var(--d-line)]">↵</kbd>
            <span>{{ local ? 'Jump' : 'Open' }}</span>
          </span>
          <span class="inline-flex items-center gap-1">
            <kbd class="grid h-[18px] min-w-[18px] place-items-center bg-(--d-raised) px-1 font-mono text-[10px] shadow-[inset_0_0_0_var(--hair)_var(--d-line)]">Esc</kbd>
            <span>Close</span>
          </span>
        </div>
      </div>
    </template>
  </LazyUContentSearch>
</template>

<style>
/* The font leaves more room above its letters than below, so a full-height highlight reaches the line above. */
[data-slot='itemLabelBase'] > mark,
[data-slot='itemDescription'] > mark {
  background: linear-gradient(color-mix(in srgb, var(--ui-primary) 15%, transparent) 0 0) 0 100% / 100% calc(100% - 2px) no-repeat;
}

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
    animation: d-sections-in 150ms var(--d-ease);
  }
}

@keyframes d-sections-in {
  from { opacity: 0.4; transform: translateX(4px); }
}
</style>
