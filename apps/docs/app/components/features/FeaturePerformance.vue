<script setup lang="ts">
import { benchmarks } from '../../utils/benchmarks'

defineProps<{
  link?: string
  linkLabel?: string
}>()

const active = shallowRef(benchmarks[0]!)
</script>

<template>
  <section class="py-24 md:py-32" data-section="features-feature-performance">
    <p v-if="$slots.headline" class="section-label">
      <slot name="headline" mdc-unwrap="p" />
    </p>
    <div class="relative mb-5">
      <h2 class="section-title max-w-2xl">
        <slot name="title" mdc-unwrap="p" /><span class="text-primary">.</span>
      </h2>
      <div aria-hidden="true" class="title-glow section-title max-w-2xl">
        <slot name="title" mdc-unwrap="p" /><span class="text-primary">.</span>
      </div>
    </div>
    <p v-if="$slots.description" class="max-w-lg text-sm leading-relaxed text-muted">
      <slot name="description" mdc-unwrap="p" />
    </p>
    <NuxtLink v-if="link" :to="link" class="mt-4 inline-flex items-center gap-1.5 font-mono text-xs text-muted hover:text-primary transition-colors">
      {{ linkLabel || 'Learn more' }}
      <UIcon name="i-lucide-arrow-right" class="size-3" />
    </NuxtLink>

    <div class="mt-8 border border-muted bg-default font-mono text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-muted p-3 sm:px-5">
        <div role="group" aria-label="Benchmark workload" class="flex flex-wrap gap-1">
          <button
            v-for="bench in benchmarks"
            :key="bench.work"
            type="button"
            class="cursor-pointer border px-1 py-2 text-[11px] transition-colors focus-visible:outline-primary sm:px-3 sm:text-xs"
            :class="active === bench ? 'border-primary/30 bg-primary/10 text-highlighted' : 'border-transparent text-muted hover:text-highlighted'"
            :aria-pressed="active === bench"
            @click="active = bench"
          >
            {{ bench.work }}
          </button>
        </div>
        <span class="text-muted">µs per record · lower is faster</span>
      </div>
      <div class="grid divide-y divide-muted md:grid-cols-2 md:divide-x md:divide-y-0" aria-live="polite">
        <div v-for="{ node, entries } in active.runs" :key="node" class="p-4 sm:p-6">
          <div class="mb-4 flex items-center justify-between gap-2">
            <span class="text-highlighted">Node.js {{ node }}</span>
            <span class="font-medium text-highlighted">Fastest: {{ entries[0]![0] }}</span>
          </div>
          <div class="grid grid-rows-6">
            <div
              v-for="([name, time], index) in entries"
              :key="name"
              class="flex h-9 items-center gap-3 tabular-nums"
              :class="index === 0 ? 'text-highlighted font-medium' : 'text-muted'"
            >
              <span class="w-16">{{ name }}</span>
              <div class="flex-1 bg-elevated">
                <div
                  class="h-2 origin-left motion-safe:transition-transform"
                  :class="index === 0 ? 'bg-primary' : 'bg-neutral-500'"
                  :style="{ transform: `scaleX(${time / active.max})` }"
                />
              </div>
              <span>{{ time.toFixed(2) }} µs</span>
            </div>
          </div>
        </div>
      </div>
      <p class="border-t border-muted px-4 py-3 text-[11px] text-muted sm:px-6">
        Apple M4 Pro · median of three runs · evlog 3 beta · redaction off
      </p>
    </div>
  </section>
</template>
