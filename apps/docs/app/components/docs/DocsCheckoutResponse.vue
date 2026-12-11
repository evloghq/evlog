<script setup lang="ts">
const fields = Object.entries(checkoutResponse)
const over = ref<string>()
</script>

<template>
  <div class="response grid min-w-0 items-center gap-4 p-4" @pointerleave="over = undefined">
    <div class="min-w-0 font-mono text-xs/6 text-muted">
      <div class="mb-2 flex items-center gap-3">
        <span class="text-(--d-out-error)">HTTP 402</span>
        <span class="text-dimmed">application/json</span>
      </div>
      <pre class="whitespace-pre-wrap"><code>{<span
        v-for="([key, value], i) in fields"
        :key
        class="response-line block pl-[2ch]"
        :data-lit="over === key"
        @pointerenter="over = key"
        @pointerleave="over = undefined"
      ><span class="text-(--d-out-key)">"{{ key }}"</span>: <span class="text-default">{{ JSON.stringify(value) }}</span>{{ i < fields.length - 1 ? ',' : '' }}</span>}</code></pre>
    </div>

    <div class="notice rounded-(--d-r-lg) bg-(--d-raised-strong) p-4 text-[13px]/5 text-muted ring-1 ring-(--d-line-strong) ring-inset" aria-label="Example checkout message">
      <svg
        width="42"
        height="32"
        viewBox="0 0 42 32"
        fill="none"
        aria-hidden="true"
        class="mb-3"
      >
        <g class="card" stroke="currentColor" stroke-width="1.4">
          <rect x="3" y="5" width="32" height="21" rx="4" />
          <path d="M3 11h32M8 21h5" stroke-linecap="round" />
        </g>
        <g class="declined">
          <circle
            cx="32"
            cy="22"
            r="8"
            fill="var(--d-out-error)"
            stroke="var(--d-raised-strong)"
            stroke-width="2"
          />
          <path d="m30 20 4 4m0-4-4 4" stroke="var(--d-raised)" stroke-width="1.5" stroke-linecap="round" />
        </g>
      </svg>
      <p
        v-for="[key, value] in fields"
        :key
        class="response-line first-of-type:mb-1 first-of-type:text-[15px] first-of-type:font-medium first-of-type:text-highlighted"
        :data-lit="over === key"
        @pointerenter="over = key"
        @pointerleave="over = undefined"
      >
        {{ key === 'message' ? value : `${value}.` }}
      </p>
    </div>
  </div>
</template>

<style scoped>
@container (width >= 41rem) {
  .response {
    grid-template-columns: minmax(0, 1fr) 16rem;
    padding: 20px;
  }
}

@container (width < 41rem) {
  .notice svg { display: none; }
}

.response-line[data-lit='true'] {
  background: color-mix(in srgb, var(--d-signal) 13%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--d-signal) 13%, transparent);
  border-radius: 2px;
}

@media (prefers-reduced-motion: no-preference) {
  .response-line { transition: background-color 160ms, box-shadow 160ms; }
  .response[data-on='true'] .notice { animation: deliver 400ms var(--d-ease); }
  .response[data-on='true'] .card { animation: decline 450ms 90ms ease-out; }
  .response[data-on='true'] .declined {
    transform-origin: 32px 22px;
    animation: stamp 340ms 120ms cubic-bezier(0.2, 1.5, 0.4, 1) both;
  }
}

@keyframes deliver {
  from { opacity: 0; transform: translateX(-12px) scale(0.97); }
}

@keyframes decline {
  25% { transform: translateX(-2px) rotate(-3deg); }
  50% { transform: translateX(2px); }
  75% { transform: translateX(-1px); }
}

@keyframes stamp {
  from { transform: scale(0); }
}
</style>
