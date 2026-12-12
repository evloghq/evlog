<script setup lang="ts">
import { loginCalls, loginExample } from '../../utils/mapDemo'
import DocsCopyButton from '../docs/DocsCopyButton.vue'
import DocsFigure from '../docs/DocsFigure.vue'
import DocsMapChange from '../docs/DocsMapChange.vue'

const enabled = reactive({ 'useLogger': true, 'log.set': true, 'log.audit': false })
const example = computed(() => loginExample(enabled))

function toggle(name: keyof typeof enabled, checked: boolean) {
  enabled[name] = checked
  if (name === 'useLogger' && !checked) {
    enabled['log.set'] = false
    enabled['log.audit'] = false
  } else if (checked) {
    enabled.useLogger = true
  }
}
</script>

<template>
  <DocsFigure
    data-section="map-score-climb"
    class="@container text-xs/5 tabular-nums"
    caption="Copy the handler with your selected calls. This Nuxt example assumes signIn(event) returns a user with an id."
    still
  >
    <div class="flex h-11 items-center justify-between border-b border-(--d-line) pr-2 pl-4">
      <code class="text-default"><span class="@max-[23rem]:hidden">server/api/</span>auth/login.post.ts</code>
      <DocsCopyButton :key="example.source" :source="() => example.source" label="Copy handler" compact />
    </div>
    <div class="bg-(--ui-bg) py-3 font-mono @max-[24rem]:text-[11px] @max-[18rem]:text-[10.5px]" role="group" aria-label="Include calls in the login handler">
      <pre class="pb-1">{{ example.start }}</pre>
      <DocsMapChange
        v-for="call in loginCalls"
        :key="call.name"
        :model-value="enabled[call.name]"
        :label="`${call.name}, ${call.rule}, ${call.weight} points`"
        @update:model-value="toggle(call.name, $event)"
      >
        <code class="min-w-0 whitespace-pre-wrap motion-safe:transition-colors" :class="enabled[call.name] ? 'text-highlighted' : 'text-dimmed'">{{ call.code }}</code>
        <span class="ml-auto @max-[27rem]:hidden">{{ call.rule }}</span>
        <span class="shrink-0 text-(--d-out-error) @max-[27rem]:ml-auto" :class="{ invisible: enabled[call.name] }">−{{ call.weight }}</span>
      </DocsMapChange>
      <pre class="pt-1">{{ example.end }}</pre>
    </div>
    <output class="relative flex h-12 items-center justify-between gap-2 border-t border-(--d-line) px-4 font-mono" aria-atomic="true">
      <span class="absolute inset-x-0 -top-px h-px origin-left bg-(--ui-text-highlighted) motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--d-ease)" :style="{ transform: `scaleX(${example.score / 100})` }" />
      <span class="text-muted">{{ ['100', ...example.losses].join(' − ') }}</span>
      <span class="text-muted"><span class="mr-2 font-sans @max-[26rem]:hidden">Handler score</span><span class="text-base text-highlighted">{{ example.score }}</span>/100</span>
    </output>
  </DocsFigure>
</template>

<style scoped>
pre {
  padding-inline: calc(2.75rem - 2ch) 0.75rem;
  color: var(--ui-text-muted);
  white-space: pre-wrap;
  text-wrap-style: balance;
}
@container (width < 24rem) {
  pre { padding-inline: calc(2.25rem - 2ch) 0.375rem; }
}
</style>
