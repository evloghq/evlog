<script setup lang="ts">
import { reviewExample } from '../../utils/mapDemo'
import DocsCopyButton from '../docs/DocsCopyButton.vue'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsMapChange from '../docs/DocsMapChange.vue'

const edits = [
  { route: 'login', change: 'Add log.audit()', before: 75 },
  { route: 'checkout', change: 'Remove log.audit()', before: 100 },
  { route: 'reports', change: 'Add unlogged route', before: null },
] as const
const changes = reactive({ login: true, checkout: true, reports: false })
const minimum = ref(80)
const review = computed(() => reviewExample(changes, minimum.value))
const command = 'evlog map --baseline'
const floor = computed(() => `--min-score ${minimum.value}`)
</script>

<template>
  <DocsFigure data-section="map-pr-gate" class="@container text-xs/5 text-muted tabular-nums" still>
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) px-4">
      <span>Changes in this PR</span>
      <span>Base <span class="mx-1">→</span> PR</span>
    </div>
    <div role="group" aria-label="Changes in this PR" class="py-1.5">
      <DocsMapChange
        v-for="edit in edits"
        :key="edit.route"
        v-model="changes[edit.route]"
        :label="`${edit.change} on /api/${edit.route}`"
      >
        <span class="grid grow @min-[29rem]:grid-cols-[10rem_1fr]" :class="{ 'text-dimmed': !changes[edit.route] }">
          <code :class="{ 'text-highlighted': changes[edit.route] }">/api/{{ edit.route }}</code>
          <span>{{ edit.change }}</span>
        </span>
        <span class="scores">
          <span>{{ edit.before ?? '·' }}</span>
          <span class="text-dimmed">→</span>
          <span :class="{ 'text-highlighted': changes[edit.route] }">{{ review[edit.route] || '·' }}</span>
        </span>
      </DocsMapChange>
    </div>
    <div class="flex h-11 items-center justify-between border-t border-(--d-line) px-4 text-default">
      <span class="mr-4 @max-[29rem]:sr-only">Project score</span>
      <code class="grow @max-[19rem]:text-[11px]">({{ review.login }}×2 + {{ review.checkout }}×2{{ changes.reports ? ` + ${review.reports}` : '' }}) / {{ review.weight }}</code>
      <span class="scores"><span>88</span><span class="text-dimmed">→</span><span class="text-highlighted">{{ review.score }}</span></span>
    </div>
    <div class="checks grid items-center gap-x-4 gap-y-2 border-t border-(--d-line) bg-(--ui-bg) px-4 py-3">
      <code class="w-[15ch] text-default">{{ floor }}</code>
      <div class="slider relative mx-2 h-0.5 bg-(--d-rail) has-focus-visible:outline-2 has-focus-visible:outline-offset-4">
        <span class="absolute inset-0 origin-left bg-muted" :style="{ transform: `scaleX(${minimum / 100})` }" />
        <span class="absolute top-1/2 h-4 w-px -translate-y-1/2 bg-(--ui-text-highlighted)" :style="{ left: `${review.score}%` }" />
        <span class="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-(--ui-text-highlighted)" :style="{ left: `${minimum}%` }" />
        <input
          v-model.number="minimum"
          type="range"
          min="0"
          max="100"
          aria-label="Minimum project score"
          :aria-valuetext="`${minimum}, project score ${review.score}`"
          class="absolute top-1/2 -left-2 h-8 w-[calc(100%+16px)] -translate-y-1/2 cursor-ew-resize opacity-0"
        >
      </div>
      <span class="text-right" :class="review.meetsFloor ? 'text-(--d-out-ok)' : 'text-(--d-out-error)'">{{ review.meetsFloor ? 'Pass' : 'Fail' }}</span>
      <code class="text-default">--baseline</code>
      <span class="reason">{{ review.regressed ? 'Checkout lost its audit record' : changes.reports ? 'Reports has no baseline yet' : 'No existing check regressed' }}</span>
      <span class="text-right" :class="review.regressed ? 'text-(--d-out-error)' : 'text-(--d-out-ok)'">{{ review.regressed ? 'Fail' : 'Pass' }}</span>
    </div>
    <div class="flex items-center gap-2 border-t border-(--d-line) py-2 pr-2 pl-4">
      <code class="min-w-0 grow text-default">{{ command }} <span class="@max-[30rem]:block">{{ floor }}</span></code>
      <output class="shrink-0 font-mono" :class="review.exit ? 'text-(--d-out-error)' : 'text-(--d-out-ok)'">
        <span class="sr-only">Project score {{ review.score }}. Floor {{ review.meetsFloor ? 'passed' : 'failed' }}. Baseline {{ review.regressed ? 'failed' : 'passed' }}.</span>
        exit {{ review.exit }}
      </output>
      <DocsCopyButton :key="floor" :source="() => `${command} ${floor}`" label="Copy command" compact />
    </div>
  </DocsFigure>
</template>

<style scoped>
.scores {
  display: grid;
  grid-template-columns: 3ch 1ch 3ch;
  gap: 0.5rem;
  font-family: var(--font-mono);
  text-align: right;
}
.checks { grid-template-columns: 16ch 1fr 4ch; }
@container (width < 32rem) {
  .checks { grid-template-columns: auto 1fr 4ch; }
  .reason { grid-column: 1 / -1; order: 1; }
  .checks > :last-child { grid-column: 3; }
}
@container (width < 24rem) {
  .slider { grid-area: 2 / 1 / 3 / -1; margin-block: 0.5rem; }
  .slider + span { grid-column: 3; }
}
</style>
