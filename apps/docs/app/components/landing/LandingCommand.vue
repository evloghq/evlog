<script setup lang="ts">
const props = defineProps<{ agent?: boolean }>()

// A site serving a prerelease installs it from its npm dist-tag.
const beta = rootVersion(configuredVersions())?.prerelease
const command = beta ? 'npx evlog@beta init' : 'npx evlog init'
const prompt = `Set up evlog in this app. Run \`${command} --json\` in the app directory and complete any manual steps for its framework. Make a local request and show me the wide event it produced, including the route, status, and duration.`
const text = computed(() => props.agent ? prompt : command)

const done = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  await navigator.clipboard.writeText(text.value)
  done.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    done.value = false
  }, 1600)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button
    type="button"
    class="cmd"
    :class="{ done, prompt: agent }"
    :data-copy="text"
    :aria-label="agent ? 'Onboard your agent: copy setup prompt' : `Copy install command: ${command}`"
    @click="copy"
  >
    <span v-if="agent" aria-hidden="true">Onboard your agent</span>
    <code v-else>{{ command }}</code>
    <span class="cp">
      <svg class="i-copy" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /><rect x="5.5" y="5.5" width="8" height="8" rx="1" /></svg><svg class="i-ok" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
    </span>
    <span class="tip" aria-hidden="true">
      <template v-if="agent">
        <UIcon name="i-simple-icons-claude" mode="svg" />
        <UIcon name="i-simple-icons-cursor" mode="svg" />
        <UIcon name="i-simple-icons-githubcopilot" mode="svg" />
        {{ done ? 'Prompt copied' : 'Copy setup prompt' }}
      </template>
      <template v-else>
        {{ done ? 'Copied' : 'Copy command' }}
      </template>
    </span>
    <span class="sr" role="status">{{ done ? 'Copied' : '' }}</span>
  </button>
</template>

<style>
.lp .actions .cmd {
  background: linear-gradient(#ffffff08, transparent) #14161b;
  color: #d9dfe9;
  box-shadow: inset 0 0 0 1px #d5e3ff20, inset 0 1px #ffffff0a, 0 2px 4px #0003;
  code { color: inherit; font: 13px/20px var(--mono); letter-spacing: -.025em; }
  .cp { display: grid; color: #a6afbe; transition: color .2s; }
  .cp svg { grid-area: 1 / 1; transition: opacity .16s, scale .24s var(--ease); }
  .i-ok, &.done .i-copy { opacity: 0; scale: .6; }
  &.done .i-ok { opacity: 1; scale: 1; color: #a7d7ff; }
  &:is(:focus-visible, :hover) { background-color: #1e222c; color: white; box-shadow: inset 0 0 0 1px #c1d9ff42; }
  &:is(:focus-visible, :hover) .cp { color: #abd3ff; }
  &:active { background-color: #101116; }
  .tip {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 6px;
    top: calc(100% + 8px);
    padding: 6px 10px;
    font: 500 12px/20px var(--sans);
    letter-spacing: -.01em;
    background: #191c22;
    color: var(--fg);
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px #ffffff14, 0 4px 12px #0005;
    pointer-events: none;
    opacity: 0;
    translate: 0 -3px;
    transition: opacity .15s, translate .2s var(--ease);
  }
  .tip svg { fill: currentColor; stroke: none; width: 14px; height: 14px; }
  .tip svg:first-child { color: #f09a74; }
  .tip svg:last-child { color: #c0b9fc; margin-right: 4px; }
  &:is(.done, :focus-visible) .tip { opacity: 1; translate: none; }
  @media (hover: hover) {
    &:hover .tip { opacity: 1; translate: none; transition-delay: .2s; }
  }
  @media (max-width: 1160px) {
    &.prompt .tip { right: 0; top: auto; bottom: calc(100% + 3px); padding-block: 3px; }
  }
}
</style>
