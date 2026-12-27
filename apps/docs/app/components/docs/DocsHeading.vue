<script setup lang="ts">
import { Fragment, Text } from 'vue'
import type { VNode } from 'vue'

type Child = VNode | string

const props = defineProps<{ id?: string, level: 2 | 3 | 4 }>()
const slots = defineSlots<{ default?:() => Child[] }>()

const classes = {
  2: 'mt-16 mb-4 pt-6 border-t border-(--d-line) first-of-type:mt-12 first-of-type:pt-0 first-of-type:border-t-0 text-[22px]/[1.28] font-[580] tracking-[-0.02em]',
  3: 'mt-10 mb-3 text-[16.5px]/[1.38] font-[560] tracking-[-0.012em]',
  4: 'mt-8 mb-2 text-[14.5px]/6 font-[560] tracking-[-0.005em]',
}

// A slot forwarded by DocsH2 arrives wrapped in a fragment.
function flatten(nodes: Child[]): Child[] {
  return nodes.flatMap(node => (typeof node !== 'string' && node.type === Fragment && Array.isArray(node.children)
    ? flatten(node.children as Child[])
    : [node]))
}

const version = ref(0)
onBeforeUpdate(() => version.value++)

// `## 1. Install the package` is a step: its number is set apart from the title.
const parts = computed(() => {
  // Slots are not reactive; read them again on every render.
  void version.value
  const nodes = flatten(slots.default?.() ?? [])
  const [first, ...rest] = nodes
  const lead = typeof first === 'string' ? first : first?.type === Text ? String(first.children) : undefined
  const numbered = props.level === 2 ? lead?.match(/^(\d+)\.\s+/) : undefined
  return {
    step: numbered?.[1],
    body: numbered ? [lead!.slice(numbered[0].length), ...rest] : nodes,
  }
})

const body = (given: { nodes: Child[] }) => given.nodes
body.props = ['nodes']

// Lit for a moment after a jump from the table of contents or a link, so the reader sees where they landed.
const arrived = useDocsArrived()
const landed = computed(() => Boolean(props.id) && arrived.value === props.id)

const hang = computed(() => {
  if (parts.value.step) return undefined
  const [first] = parts.value.body
  const text = typeof first === 'string' ? first : first?.type === Text ? String(first.children) : ''
  return opticalHang(text) ? `-${opticalHang(text)}em` : undefined
})

const { copy, copied } = useDocsClipboard()

function copyLink() {
  copy(`${location.origin}${location.pathname}#${props.id}`)
}
</script>

<template>
  <component
    :is="`h${props.level}`"
    :id="props.id"
    class="scroll-mt-28 text-highlighted text-balance [&_code]:text-[0.88em]"
    :class="classes[props.level]"
    :style="{ marginLeft: hang }"
  >
    <component
      :is="props.id ? 'a' : 'span'"
      :href="props.id ? `#${props.id}` : undefined"
      class="group/h relative"
      :class="{ 'flex w-fit items-start gap-3': parts.step }"
      @click="props.id && copyLink()"
    >
      <span v-if="parts.step" class="flex h-[1lh] shrink-0 items-center">
        <span
          class="d-stepmark d-stack size-6 place-items-center rounded-full font-mono text-[12px] font-medium tracking-normal"
          :data-landed="landed || undefined"
          :data-copied="copied || undefined"
        >
          <span class="transition-opacity duration-150" :class="{ 'opacity-0': copied }">{{ parts.step }}</span>
          <svg
            class="size-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="11.5" pathLength="1" transform="rotate(-90 12 12)" />
            <path d="m7.8 12.3 2.8 2.8 5.8-6.2" pathLength="1" class="d-check" :data-on="copied" stroke-width="1.5" />
          </svg>
        </span>
      </span>
      <span
        v-else-if="props.id"
        aria-hidden="true"
        class="absolute top-0 -left-[0.95em] hidden w-[0.62em] items-center *:[grid-area:1/1] font-normal text-dimmed opacity-0 transition-[opacity,transform,color] duration-200 ease-(--d-ease) group-hover/h:translate-x-0 group-hover/h:opacity-100 group-focus-visible/h:opacity-100 sm:grid"
        :class="copied || landed ? 'translate-x-0 text-highlighted opacity-100' : 'translate-x-1'"
      >
        <span class="d-xfade" :data-on="!copied">#</span>
        <svg viewBox="0 0 12 12" class="d-xfade size-[0.6em] self-center text-(--d-out-ok)" :data-on="copied" fill="none">
          <path
            d="M2.5 6.4 4.9 8.7 9.5 3.6"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            pathLength="1"
            class="d-check"
            :data-on="copied"
          />
        </svg>
      </span>
      <span><component :is="body" :nodes="parts.body" /></span>
      <span
        v-if="props.id"
        class="d-xfade pointer-events-none absolute bottom-full left-0 mb-1 text-[12.5px]/5 font-normal tracking-normal whitespace-nowrap text-muted"
        :data-on="copied"
        role="status"
      >{{ copied ? 'Link copied' : '' }}</span>
    </component>
  </component>
</template>
