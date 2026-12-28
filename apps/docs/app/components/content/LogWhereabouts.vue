<script setup lang="ts">
const causes = [
  { see: 'A request from yesterday is missing', where: 'Deleted', why: 'Vercel keeps runtime logs for one hour on Hobby and one day on Pro.', check: 'Widen the time range, then check your plan.', to: '#_1-the-window-is-too-short' },
  { see: 'The page works but never logs', where: 'In the build logs', why: 'A static page runs once, during next build.', check: 'Look for ○ next to the route in the build output.', to: '#_2-the-line-ran-during-the-build' },
  { see: 'It logs once, then goes quiet', where: 'Never written', why: 'A cache answered and your code did not run.', check: 'Open the request and read Vercel Cache. HIT means cached.', to: '#_3-a-cache-answered' },
  { see: 'A click handler never logs', where: 'In the visitor’s browser', why: 'Client components run their handlers in the browser.', check: 'Look for \'use client\' at the top of the file.', to: '#_4-it-is-in-the-browser' },
  { see: 'Errors show, console.log does not', where: 'Removed by the build', why: 'removeConsole strips the server code as well.', check: 'Search next.config for removeConsole.', to: '#_5-the-build-deleted-it' },
  { see: 'The first lines of a request are gone', where: 'Cut off', why: 'A request keeps its last 256 lines, up to 1 MB.', check: 'Look for a loop that logs every item.', to: '#_6-there-was-too-much-of-it' },
  { see: 'Vercel has it, my log service does not', where: 'Frozen with the function', why: 'The response went out before the log did.', check: 'Look for a fetch nobody waits for, or a batch timer.', to: '#_7-the-function-stopped-before-the-log-left' },
]
const picked = ref(1)
const cause = computed(() => causes[picked.value]!)
</script>

<template>
  <DocsFigure data-section="log-whereabouts" caption="Choose what you see. Each cause has its own section below." still>
    <div class="grid sm:grid-cols-2">
      <div class="border-b border-(--d-line) p-2 sm:border-r sm:border-b-0 sm:p-3">
        <button
          v-for="(item, i) in causes"
          :key="item.see"
          type="button"
          class="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-[14px]/5 transition-colors duration-150"
          :class="picked === i ? 'bg-(--d-raised-strong) text-highlighted' : 'text-muted hover:text-highlighted'"
          :aria-pressed="picked === i"
          @click="picked = i"
        >
          <span class="size-1.5 shrink-0 rounded-full transition-colors" :class="picked === i ? 'bg-(--d-signal-text)' : 'bg-(--d-rail)'" />
          {{ item.see }}
        </button>
      </div>
      <div class="flex min-h-[19rem] flex-col sm:min-h-[17rem] p-5 sm:p-7" aria-live="polite">
        <p class="text-[13px] text-dimmed">
          Your line is
        </p>
        <p class="mt-1.5 text-[26px]/8 tracking-[-0.025em] text-balance text-highlighted">
          {{ cause.where }}
        </p>
        <p class="mt-4 text-[14.5px]/6 text-pretty text-muted">
          {{ cause.why }}
        </p>
        <p class="mt-2 text-[14.5px]/6 text-pretty text-default">
          {{ cause.check }}
        </p>
        <a :href="cause.to" class="mt-auto w-fit pt-5 text-[14px] text-highlighted underline decoration-(--d-rail) underline-offset-4 transition-colors hover:decoration-current">Read how to fix it</a>
      </div>
    </div>
  </DocsFigure>
</template>
