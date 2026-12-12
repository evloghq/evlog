<script setup lang="ts">
import { auditFindings } from '../../utils/mapDemo'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsMapChange from '../docs/DocsMapChange.vue'

const audited = reactive({ billing: false, profile: false })
const rows = computed(() => auditFindings(audited.billing, audited.profile))
const explanation = computed(() => {
  if (audited.billing && audited.profile) return 'Both writes now leave a record. Only billing needed one to score 100.'
  if (audited.billing) return 'The first audit call makes Map suggest recording profile changes too. Suggestions cost no points.'
  if (audited.profile) return 'The profile record covers a different write. Billing still needs its own audit record.'
  return 'Map flags billing as a money route. Without an audit record it loses 25 points.'
})
</script>

<template>
  <DocsFigure data-section="map-rules-matrix" class="@container text-xs/5 text-muted" still>
    <div class="flex h-10 items-center justify-between border-b border-(--d-line) px-4">
      <span>Include <code class="text-default">log.audit()</code></span>
      <span>Handler score</span>
    </div>
    <div role="group" aria-label="Audit these writes" class="py-1">
      <DocsMapChange v-for="row in rows" :key="row.route" v-model="audited[row.route]" :label="`Audit ${row.route} writes`" class="py-3">
        <span class="grid grow items-center gap-x-2 @min-[33rem]:grid-cols-[1fr_13rem]">
          <code class="text-default">POST /api/{{ row.route }}</code>
          <span v-if="row.finding === 'audit'" class="text-(--d-out-error)">Missing <code>audit</code> (−25)</span>
          <span v-else-if="row.finding === 'audit-coverage'">Optional <code class="text-default">audit-coverage</code></span>
          <span v-else>{{ audited[row.route] ? 'Recorded' : 'No suggestion' }}</span>
        </span>
        <span class="font-mono text-highlighted tabular-nums">{{ row.score }}</span>
      </DocsMapChange>
    </div>
    <output class="flex min-h-16 items-center border-t border-(--d-line) bg-(--ui-bg) px-4 py-2 text-[13px] text-pretty @max-[31rem]:min-h-20 @max-[22rem]:min-h-24">{{ explanation }}</output>
  </DocsFigure>
</template>
