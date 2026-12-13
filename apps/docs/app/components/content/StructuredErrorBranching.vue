<script setup lang="ts">
import { checkoutBranches, checkoutFailures, checkoutPreview } from '../../utils/errorBranches'
import DocsFigure from '../docs/DocsFigure.vue'

const name = useId()
const selected = ref(0)
const reworded = ref(false)
const acted = ref(false)
const preview = computed(() => checkoutPreview(checkoutFailures[selected.value]!.error, reworded.value))
const action = computed(() => acted.value ? preview.value.branch.reset : preview.value.branch.action)
const fields = ['status', 'message', 'code', 'why', 'fix'] as const
const items = [['Tee', '$39.99'], ['Cap', '$25.00'], ['Tote', '$35.00']]

watch(selected, () => {
  acted.value = false
})
</script>

<template>
  <DocsFigure class="@container" data-section="structured-error-branching" aria-label="Checkout recovery by error code" still>
    <div class="flex items-center justify-between gap-2 border-b border-(--d-line) p-2 text-[12.5px]">
      <span class="pl-2 font-mono text-xs text-muted @max-[35rem]:hidden">POST /api/checkout</span>
      <div role="radiogroup" aria-label="Checkout failure" class="relative grid grid-cols-3 @max-[35rem]:w-full">
        <span
          class="absolute inset-y-0 w-1/3 rounded-(--d-r-md) bg-(--d-raised-strong) motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--d-ease)"
          :style="{ transform: `translateX(${selected * 100}%)` }"
          aria-hidden="true"
        />
        <label
          v-for="(failure, i) in checkoutFailures"
          :key="failure.label"
          class="choice relative flex cursor-pointer items-center justify-center gap-1.5 rounded-(--d-r-md) px-2 py-1.5 text-muted hover:text-highlighted has-checked:text-highlighted motion-safe:transition-colors"
        >
          <input v-model="selected" :name type="radio" :value="i" class="sr-only">
          <UIcon :name="failure.icon" class="size-3.5" />
          {{ failure.label }}
        </label>
      </div>
    </div>

    <div class="border-b border-(--d-line) px-4 pt-2 pb-3 font-mono text-xs/5">
      <div class="mb-1 flex items-center justify-between text-default">
        <code>parseError(err)</code>
        <button
          type="button"
          class="-mr-2 inline-flex h-8 items-center gap-1.5 rounded-(--d-r-md) px-2 font-sans text-muted hover:bg-(--d-raised-strong) hover:text-highlighted motion-safe:transition-colors"
          @click="reworded = !reworded"
        >
          <UIcon :name="reworded ? 'i-lucide-undo-2' : 'i-lucide-pencil-line'" class="size-3.5" />
          {{ reworded ? 'Restore message' : 'Reword message' }}
        </button>
      </div>
      <dl class="fields grid gap-y-0.5">
        <div v-for="field in fields" :key="field" class="flex min-w-0">
          <dt class="w-[9ch] shrink-0 text-muted">
            {{ field }}:
          </dt>
          <dd class="d-stack min-w-0 text-default">
            <span v-if="field === 'fix'" class="invisible" aria-hidden="true">{{ checkoutFailures[0].error.fix }}</span>
            <span
              :key="preview.error[field]"
              class="value justify-self-start"
              :class="{
                'text-(--d-out-error)': field === 'status',
                'text-(--d-signal-text)': field === 'code',
                'changed': field === 'message' && reworded,
              }"
            >{{ preview.error[field] }}</span>
          </dd>
        </div>
      </dl>
    </div>

    <div class="result grid items-center p-4">
      <div class="min-w-0 font-mono text-xs/5 text-default">
        <code>switch (error.<span class="text-(--d-signal-text)">code</span>)</code>
        <div class="relative mt-2 -ml-2">
          <span
            aria-hidden="true"
            class="cursor"
            :style="{ transform: `translateY(${checkoutBranches.indexOf(preview.branch) * 100}%)` }"
          />
          <div
            v-for="(branch, i) in checkoutBranches"
            :key="branch.call"
            class="branch relative flex items-center pl-2 text-muted"
            :aria-current="preview.branch === branch || undefined"
          >
            <div class="shrink-0">
              <span v-if="branch.code">case <span class="condition">'{{ branch.code }}'</span></span>
              <span v-else class="condition">default</span>
              <div class="flex items-center gap-1.5">
                <UIcon name="i-lucide-corner-down-right" class="size-3.5" />
                {{ branch.call }}
              </div>
            </div>
            <svg viewBox="0 -24 100 48" preserveAspectRatio="none" aria-hidden="true" class="wire ml-3 h-12 min-w-0 flex-1 overflow-visible" fill="none">
              <path
                :d="`M0 0 H12 C55 0 45 ${(1 - i) * 48} 88 ${(1 - i) * 48} H100`"
                vector-effect="non-scaling-stroke"
                stroke="currentColor"
                pathLength="1"
              />
            </svg>
          </div>
        </div>
      </div>

      <div class="checkout relative rounded-(--d-r-lg) bg-(--d-raised-strong) p-3.5 text-xs/5 text-muted ring-1 ring-(--d-line-strong) ring-inset">
        <div class="flex items-center justify-between gap-2">
          <span class="font-medium text-default">Checkout</span>
          <span class="tabular-nums">3 items · $99.99</span>
        </div>
        <div :key="`${selected}:${acted}`" class="notice flex min-h-24 flex-col justify-center">
          <template v-if="preview.branch.code === 'PAYMENT_DECLINED'">
            <span class="relative mb-1 flex w-fit" aria-hidden="true">
              <UIcon name="i-lucide-credit-card" class="size-7" />
              <span
                class="absolute -right-1 bottom-0 grid size-3.5 place-items-center rounded-full text-(--d-raised) ring-2 ring-(--d-raised-strong)"
                :class="acted ? 'bg-(--d-out-ok)' : 'bg-(--d-out-error)'"
              >
                <UIcon :name="acted ? 'i-lucide-check' : 'i-lucide-x'" class="size-2.5" />
              </span>
            </span>
            <p class="text-[15px] font-medium text-highlighted">
              {{ acted ? 'Card updated' : 'Try another card' }}
            </p>
            <p>{{ acted ? 'Card •••• 1881 selected.' : 'Your bank declined •••• 4242.' }}</p>
          </template>
          <template v-else-if="acted">
            <div v-for="[item, price] in items" :key="item" class="flex justify-between tabular-nums">
              <span>{{ item }}</span><span>{{ price }}</span>
            </div>
          </template>
          <template v-else-if="preview.branch.code === 'CART_EXPIRED'">
            <UIcon name="i-lucide-shopping-cart" class="mb-1 size-7" />
            <p class="text-[15px] font-medium text-highlighted">
              Cart restored
            </p>
            <p>Check your items before paying.</p>
          </template>
          <div v-else class="flex items-center gap-2 rounded-(--d-r-md) bg-(--d-raised) p-3 text-[13px] text-highlighted ring-1 ring-(--d-line-strong)">
            <UIcon name="i-lucide-triangle-alert" class="size-4 text-(--d-out-error)" />
            {{ preview.error.message }}
          </div>
        </div>
        <button
          type="button"
          class="h-8 w-full rounded-(--d-r-md) bg-(--ui-text-default) font-medium text-(--d-raised) hover:bg-(--ui-text-highlighted) motion-safe:transition motion-safe:active:scale-[0.97]"
          @click="acted = !acted"
        >
          {{ action }}
        </button>
      </div>
    </div>
    <span role="status" class="sr-only">{{ preview.error.message }}. {{ preview.error.code }} runs {{ preview.branch.call }}. {{ action }}.</span>
  </DocsFigure>
</template>

<style scoped>
.choice:has(:focus-visible) {
  outline: 2px solid var(--d-signal-text);
  outline-offset: 2px;
}

.changed {
  background: color-mix(in srgb, var(--d-warn) 12%, transparent);
  border-radius: var(--d-r-sm);
  color: var(--d-warn);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--d-warn) 12%, transparent);
}

.branch, .cursor { height: 48px; }
.cursor {
  position: absolute;
  inset: 0;
  border-radius: var(--d-r-md);
  box-shadow: inset 2px 0 var(--d-signal-bright);
  background: linear-gradient(90deg, color-mix(in srgb, var(--d-signal) 13%, transparent), transparent);
}

.branch[aria-current] { z-index: 1; color: var(--ui-text-highlighted); }
.branch[aria-current] .condition { color: var(--d-signal-text); }
.wire { color: var(--d-line-strong); }
.branch[aria-current] .wire { color: var(--d-signal-text); }

@container (width >= 34rem) {
  .fields {
    grid-template-columns: 43% 1fr;
    grid-template-rows: repeat(3, auto);
    grid-auto-flow: column;
  }

  .result { grid-template-columns: minmax(0, 1fr) min(42%, 16rem); }
  .checkout { margin-top: 28px; }
  .checkout::before {
    content: '';
    position: absolute;
    z-index: 1;
    top: calc(50% - 2.5px);
    left: -2.5px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--d-signal-text);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--d-signal) 25%, transparent);
  }
}

@container (width < 34rem) {
  .result { gap: 12px; }
  .wire { display: none; }
}

@container (width < 23rem) {
  .choice { flex-direction: column; padding-inline: 0; font-size: 12px; }
}

@media (prefers-reduced-motion: no-preference) {
  .cursor { transition: transform 280ms var(--d-ease); }
  .wire, .branch, .condition { transition: color 180ms; }
  .branch[aria-current] .wire path { animation: connect 340ms var(--d-ease); }
  .value, .notice { animation: arrive 250ms var(--d-ease); }
}

@keyframes connect {
  from { stroke-dasharray: 1; stroke-dashoffset: 1; }
  to { stroke-dasharray: 1; stroke-dashoffset: 0; }
}

@keyframes arrive {
  from { opacity: 0; transform: translateY(3px); }
}
</style>
