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
  <div class="cmd" :class="{ done, beta, prompt: agent }">
    <span v-if="agent" aria-hidden="true">Onboard your agent</span>
    <template v-else>
      <span class="p" aria-hidden="true">$</span><code class="c">{{ command }}</code>
    </template>
    <button class="cp" type="button" :data-copy="text" :aria-label="agent ? 'Onboard your agent: copy setup prompt' : 'Copy install command'" @click="copy">
      <svg class="i-copy" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /><rect x="5.5" y="5.5" width="8" height="8" rx="1" /></svg><svg class="i-ok" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
    </button>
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
  </div>
</template>

<style>
/* the dist-tag is five characters of Commit Mono at 14 px wider */
.lp .cmd.beta { width: 258px; }
</style>
