<script setup lang="ts">
/** Input tokens of the first question, then what each earlier question and its answer add to the next one. */
const TURN = 363.7
const ways = [
  { document: 72_000, user: '$9.93', bill: '$18.68', says: 'Every question sends the whole textbook again, 72,000 tokens of it.' },
  { document: 6_000, user: '$2.01', bill: '$10.49', says: 'Every question sends ten pages, and the conversation so far.' },
]
const MOST = 86_207

const pages = ref(0)
const way = computed(() => ways[pages.value]!)
const height = (tokens: number) => `${tokens / MOST * 100}%`
</script>

<template>
  <DocsFigure
    data-section="question-cost"
    caption="The 40 questions user_27 asked, in order. The height of a bar is what the app sent to the model. The same day was replayed for both settings."
    still
  >
    <div class="border-b border-(--d-line) px-4 py-4 sm:px-5">
      <NowSwitch v-model="pages" :options="['Send the whole textbook', 'Send ten pages']" label="What goes with each question" />
    </div>

    <div class="px-4 pt-6 pb-5 sm:px-5">
      <div class="bars" role="img" :aria-label="`40 questions. ${way.says}`">
        <span v-for="n in 40" :key="n" class="bar">
          <span class="talk" :style="{ height: height((n - 1) * TURN) }" />
          <span class="document" :style="{ height: height(way.document) }" />
        </span>
      </div>
      <p class="mt-4 flex flex-wrap gap-x-5 text-[13px]/6 text-muted">
        <span class="legend" data-kind="document">The document</span>
        <span class="legend" data-kind="talk">The conversation so far</span>
      </p>

      <div class="mt-5 flex flex-wrap gap-x-10 gap-y-3" aria-live="polite">
        <p class="text-[13px]/5 text-dimmed">
          user_27<span class="mt-0.5 block text-[22px]/7 tracking-tight text-highlighted tabular-nums">{{ way.user }}</span>
        </p>
        <p class="text-[13px]/5 text-dimmed">
          The whole day<span class="mt-0.5 block text-[22px]/7 tracking-tight text-highlighted tabular-nums">{{ way.bill }}</span>
        </p>
        <p class="min-h-12 max-w-[34ch] text-[14px]/6 text-pretty text-muted sm:ml-auto">
          {{ way.says }}
        </p>
      </div>
    </div>
  </DocsFigure>
</template>

<style scoped>
.bars { display: grid; grid-template-columns: repeat(40, minmax(0, 1fr)); gap: 3px; height: 168px; }
.bar { display: flex; flex-direction: column; justify-content: flex-end; gap: 1px; min-height: 0; }
.document, .talk { flex-shrink: 1; border-radius: 1px; transition: height 420ms var(--d-ease); }
.document, .legend[data-kind='document']::before { background: #eef2ff; }
.talk, .legend[data-kind='talk']::before { background: #6b6c75; }
.legend { display: inline-flex; align-items: center; gap: 8px; }
.legend::before { content: ''; width: 9px; height: 9px; border-radius: 2px; }

@media (max-width: 639px) {
  .bars { gap: 2px; }
}

@media (prefers-reduced-motion: reduce) {
  .document, .talk { transition: none; }
}
</style>
