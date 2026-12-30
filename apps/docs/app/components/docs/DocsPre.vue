<script setup lang="ts">
import type { VNode } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  code?: string
  language?: string
  filename?: string
  meta?: string
  highlights?: number[]
  hideHeader?: boolean
  class?: string | string[] | Record<string, boolean>
}>()

const slots = defineSlots<{ default?:() => VNode[] }>()

// Inside a tab group the group draws the frame and the tabs carry the filename.
const grouped = inject(DOCS_CODE_GROUP, false)

// Before Vue normalizes them, a slot's children can be raw strings as well as vnodes.
function textOf(nodes: (VNode | string)[] | undefined): string {
  return (nodes ?? []).map((node) => {
    if (typeof node === 'string') return node
    if (typeof node.children === 'string') return node.children
    if (Array.isArray(node.children)) return textOf(node.children as VNode[])
    return ''
  }).join('')
}

// A block of `pnpm add` / `pnpm dlx` lines is shown in the reader's package manager.
const pm = usePackageManager()
const commands = computed(() => {
  if (grouped || !['bash', 'sh', 'shell'].includes(props.language ?? '')) return undefined
  const lines = textOf(slots.default?.()).trim().split('\n')
  const parsed = lines.map(line => toPackageManager(line.trim(), pm.value))
  return parsed.every(Boolean) ? parsed as CommandLine[] : undefined
})

const base = useTemplateRef('base')
const source = () => {
  if (commands.value) return base.value!.innerText
  if (props.code) return props.code
  const lines = base.value?.querySelectorAll<HTMLElement>(':scope > code > .line, :scope > .line')
  if (lines?.length) return [...lines].map(el => el.textContent === ' ' ? '' : (el.textContent ?? '')).join('\n')
  return base.value?.textContent ?? ''
}
</script>

<template>
  <div
    class="relative"
    :class="grouped ? '' : 'd-block my-7 overflow-hidden bg-(--d-raised)'"
  >
    <div v-if="!grouped && !props.hideHeader" class="flex h-10 items-center justify-between gap-2 border-b border-(--d-line) pr-1.5" :class="commands ? 'pl-1.5' : 'pl-3.5'">
      <DocsPmSwitch v-if="commands" />
      <DocsFilename v-else-if="props.filename" :name="props.filename" show-icon class="min-w-0 font-mono text-[12.5px] text-muted" />
      <span v-else class="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-dimmed">
        <UIcon :name="props.language === 'bash' || props.language === 'sh' || props.language === 'shell' ? 'i-lucide-terminal' : 'i-lucide-code-2'" mode="svg" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ props.language }}
      </span>
      <DocsCodeActions :key="commands && pm" :target="base" :source :language="props.language" />
    </div>

    <pre
      ref="base"
      class="d-code d-scroll-x px-4 py-4 font-mono text-[13px]/[1.75] text-default [&_.line]:block [&_.line.highlight]:-mx-4 [&_.line.highlight]:bg-(--d-raised-strong) [&_.line.highlight]:px-4"
      :class="props.class"
      v-bind="$attrs"
    ><code v-if="commands"><span v-for="(line, i) in commands" :key="i" class="line"><span style="color: #c472fb; --shiki-dark: #c472fb">{{ line.bin }}</span> <template v-if="line.verb"><span style="color: #ff518d; --shiki-dark: #ff518d">{{ line.verb }}</span> </template>{{ line.rest }}</span></code><slot v-else /></pre>
  </div>
</template>

<style scoped>
/* Keep source newlines and indent only soft breaks, including in fences without .line spans. */
:global(.d-block:has(.d-wrap[aria-pressed='true']) .d-code) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-indent: 3ch hanging each-line;
}

/* A `md` fence holds prose, such as a prompt, so nothing lines up across its lines. */
:global(.d-code.shj-lang-md) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-indent: 3ch hanging each-line;
}
</style>
