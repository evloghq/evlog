<script setup lang="ts">
import { filenameMeta } from '../../utils/codeLink'
import { frameworks, routeFile } from '../../utils/frameworks'

const props = defineProps<{ name: string, showIcon?: boolean }>()

// `route:POST /api/checkout` names the file that route lives in for the reader's framework. Every
// framework's path is rendered; the global `data-fw-*` CSS leaves one visible before first paint.
const route = computed(() => {
  const match = props.name.match(/^route:(\w+)\s+(\S+)$/)
  if (!match) return undefined
  const [, method, path] = match as [string, string, string]
  return {
    label: `${method.toUpperCase()} ${path}`,
    files: frameworks.map((f) => {
      const file = routeFile(f.id, method, path)
      return { id: f.id, ...filenameMeta(file) }
    }),
  }
})

const meta = computed(() => filenameMeta(props.name))
</script>

<template>
  <span v-if="route" class="inline-flex min-w-0 items-center gap-1.5">
    <UIcon v-if="showIcon" name="i-lucide-file-code-2" mode="svg" class="size-3.5 shrink-0 text-dimmed" aria-hidden="true" />
    <span v-for="item in route.files" :key="item.id" :data-fw-only="item.id" class="truncate">
      <span v-if="item.dir" class="text-dimmed">{{ item.dir }}</span><span class="text-default">{{ item.base }}</span>
    </span>
    <span data-fw-none class="truncate text-default">{{ route.label }}</span>
  </span>
  <span v-else class="inline-flex min-w-0 items-center gap-1.5">
    <UIcon v-if="showIcon" :name="meta.icon" mode="svg" class="size-3.5 shrink-0 text-dimmed" aria-hidden="true" />
    <span class="truncate">
      <span v-if="meta.dir" class="text-dimmed">{{ meta.dir }}</span><span class="text-default">{{ meta.base }}</span>
    </span>
  </span>
</template>
