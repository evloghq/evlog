<script setup lang="ts">
import type { NavigationItem } from 'comark-content'
import type { ProductFacts } from '~/utils/pageHeader'

const props = defineProps<{
  /** The page's own path, as the reader's browser requested it. */
  path: string
  facts?: ProductFacts
}>()

const STATUS = {
  stable: { label: 'Stable', meaning: 'The API follows semver', mark: 'bg-(--ui-text-highlighted)' },
  beta: { label: 'Beta', meaning: 'The API can still change in a minor release', mark: 'bg-(--d-warn)' },
  early: { label: 'Early', meaning: 'Expect changes between releases', mark: 'ring-1 ring-inset ring-(--ui-text-dimmed)' },
} as const

const navigation = inject<Ref<NavigationItem[]>>('navigation', ref([]))
const pages = computed(() => {
  const paths = new Set<string>()
  const walk = (nodes: NavigationItem[]) => nodes.forEach((node) => {
    if (node.page !== false) paths.add(node.path)
    walk(node.children ?? [])
  })
  walk(navigation.value ?? [])
  return paths
})
const segments = computed(() => pathSegments(props.path, pages.value))

const status = computed(() => props.facts?.status ? STATUS[props.facts.status] : undefined)
const fields = computed(() => {
  const { command, entry, package: pkg } = props.facts ?? {}
  return [
    command ? { key: 'run', value: command } : undefined,
    entry ? { key: 'import', value: entry } : undefined,
    pkg && pkg !== entry ? { key: 'package', value: pkg } : undefined,
  ].filter(Boolean) as { key: string, value: string }[]
})

// Read once: this header belongs to one request, and the page it leaves must not answer the next one.
const own = useRoute().path
const arrived = useDocsNavigated().value

const request = useDocsRequest()
const served = computed(() => request.value?.path === own ? request.value : undefined)
const state = computed(() => !arrived ? 'static' : served.value ? 'run' : 'wait')
</script>

<template>
  <div class="pe not-prose" :data-state="state">
    <p class="pe-head">
      <span class="min-w-0 break-words">
        <span aria-hidden="true" class="text-dimmed">{{ arrived ? 'NAV' : 'GET' }}&nbsp;</span>
        <template v-for="(segment, i) in segments" :key="segment.name">
          <span aria-hidden="true" class="text-dimmed">/</span>
          <NuxtLink v-if="segment.to" :to="segment.to" class="text-muted transition-colors duration-150 hover:text-highlighted">{{ segment.name }}</NuxtLink>
          <span v-else :class="i === segments.length - 1 ? 'text-default' : 'text-muted'">{{ segment.name }}</span>
        </template>
      </span>
      <span class="pe-res">
        <DocsPageTiming v-if="served" :request="served" :navigation="arrived" />
      </span>
      <i class="pe-rule" aria-hidden="true" />
    </p>

    <ul v-if="status || fields.length" class="d-rail pe-rows" data-rows>
      <li v-if="status">
        <span class="pe-key">status</span>
        <span class="inline-flex items-center gap-2 text-default">
          <span class="size-[6px] rounded-full" :class="status.mark" />
          {{ status.label }}
        </span>
        <span class="ml-2.5 text-dimmed">{{ status.meaning }}</span>
      </li>
      <li v-for="field in fields" :key="field.key">
        <span class="pe-key">{{ field.key }}</span>
        <code class="font-mono text-[12.5px] text-highlighted">{{ field.value }}</code>
        <!-- `evlog/<drain>` is a pattern, not something to paste. -->
        <DocsCopyButton v-if="!field.value.includes('<')" class="pe-copy" :source="() => field.value" />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pe {
  margin: 28px 0 36px;
  font-size: 13px;
}

.pe-head {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 10px;
  padding-bottom: 9px;
  font: 12.5px/20px var(--font-mono);
}

/* Holds its place before the answer is known, so the line never wraps when it arrives. */
.pe-res {
  min-width: calc(12ch + 20px);
  margin-left: auto;
  text-align: right;
  white-space: nowrap;
}

.pe-rule {
  position: absolute;
  inset: auto 0 0;
  height: 1px;
  background: var(--d-line-strong);
  overflow: hidden;
}

@media (prefers-reduced-motion: no-preference) {
  .pe[data-state='run'] .pe-rule::after {
    content: '';
    display: block;
    width: 48%;
    height: 100%;
    background: linear-gradient(90deg, transparent, var(--d-signal-text), transparent);
    animation: pe-rule 540ms cubic-bezier(0.32, 0, 0.3, 1) both;
  }

  .pe-res:has(button) {
    animation: pe-arrive 240ms var(--d-ease);
  }
}

@keyframes pe-arrive {
  from { opacity: 0; transform: translateX(-4px); }
}

@keyframes pe-rule {
  from { transform: translateX(-100%); }
  to { transform: translateX(210%); }
}

.pe-rows {
  margin: 0 0 0 7px;
}

.pe-rows > li {
  --rail-mid: 13px;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  padding-block: 3px;
  line-height: 20px;
}

.pe-rows > li:first-child {
  --rail-mid: 19px;
  padding-top: 9px;
}

.pe-key {
  flex: none;
  width: 4.5rem;
  font: 12px/20px var(--font-mono);
  color: var(--ui-text-dimmed);
}

.pe-copy {
  height: 20px;
  margin-left: 6px;
  opacity: 0;
  transition-property: opacity, color, background-color, box-shadow, transform;
}

.pe-rows > li:hover .pe-copy,
.pe-copy:focus-visible,
.pe-copy[data-copied='true'] {
  opacity: 1;
}

@media (hover: none) {
  .pe-copy {
    opacity: 1;
  }
}
</style>
