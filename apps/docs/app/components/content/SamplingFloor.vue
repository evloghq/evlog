<script setup lang="ts">
import { floorDecision } from '../../utils/sampling'
import DocsFigure from '../docs/DocsFigure.vue'

const calls = { none: 'No call', warn: 'log.warn()', error: 'log.error()' }
const call = ref<keyof typeof calls>('none')
const minLevel = ref<'info' | 'warn'>('warn')
const decision = computed(() => floorDecision(call.value, minLevel.value))
</script>

<template>
  <DocsFigure data-section="sampling-floor" class="@container text-[12.5px] text-muted" still>
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) px-4 font-mono text-xs">
      <span class="text-default"><span class="@max-[21rem]:hidden">POST </span>/api/users <span class="text-(--d-out-error)">500</span></span>
      <label class="relative -mr-2 flex h-8 cursor-pointer items-center gap-1 rounded-(--d-r-md) px-2 hover:bg-(--d-raised-strong) has-focus-visible:outline-2">
        minLevel: <span class="text-highlighted">'{{ minLevel }}'</span>
        <UIcon name="i-lucide-chevron-down" class="size-3" />
        <select v-model="minLevel" aria-label="Minimum event level" class="absolute inset-0 size-full cursor-pointer opacity-0">
          <option>info</option>
          <option>warn</option>
        </select>
      </label>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <span class="@max-[28rem]:hidden">Before returning 500</span>
      <div role="group" aria-label="Before returning 500" class="-mx-2 flex justify-between @max-[28rem]:grow">
        <button
          v-for="(label, key) in calls"
          :key
          type="button"
          class="h-8 rounded-(--d-r-md) px-2 font-mono text-xs hover:text-highlighted aria-pressed:bg-(--d-raised-strong) aria-pressed:text-highlighted motion-safe:transition-colors @max-[21rem]:px-1 @max-[21rem]:text-[11px]"
          :aria-pressed="key === call"
          @click="call = key"
        >
          {{ label }}
        </button>
      </div>
    </div>
    <output class="grid grid-cols-[1fr_1fr_auto] gap-2 border-t border-(--d-line) bg-(--ui-bg) px-4 py-3 text-xs/5 tabular-nums" aria-atomic="true">
      <span>Level<br><code class="text-highlighted">{{ decision.level }} {{ decision.kept ? '≥' : '&lt;' }} {{ minLevel }}</code></span>
      <span>Keep rule<br><code v-if="decision.kept" class="text-highlighted">500 ≥ 400</code><span v-else>Skipped</span></span>
      <span class="text-right">Event<br><span :class="decision.kept ? 'text-(--d-out-ok)' : 'text-highlighted'">{{ decision.kept ? 'Kept' : 'Dropped' }}</span></span>
    </output>
  </DocsFigure>
</template>
