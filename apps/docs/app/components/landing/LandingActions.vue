<script setup lang="ts">
defineProps<{ agent?: boolean }>()
</script>

<template>
  <div class="actions">
    <NuxtLink class="start-link" to="/start/quick-start">
      <slot />
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5" /></svg>
    </NuxtLink>
    <LandingCommand v-if="agent" agent />
    <LandingCommand />
  </div>
</template>

<style>
.lp .actions {
  display: flex;
  align-items: center;
  gap: 10px;
  font: 500 14px/20px var(--sans);
  white-space: nowrap;

  > :is(a, button) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 42px;
    gap: 10px;
    padding: 0 14px;
    border-radius: 10px;
    letter-spacing: -.02em;
    transition: background-color .2s, box-shadow .2s, color .2s, translate .18s var(--ease);
  }
  > :focus-visible { outline: 2px solid #90baff; outline-offset: 3px; }
  > :active { translate: 0 1px; transition-duration: 60ms; }
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
  svg :is(path, rect) { stroke-width: 1.35; }
  .start-link {
    padding-left: 17px;
    gap: 14px;
    color: #0a101d;
    background: linear-gradient(175deg, #ffffffbf, transparent 75%) #dde4ef;
    box-shadow: inset 0 1px white, inset 0 -1px #bcc6da, 0 2px 5px #0006;
  }
  .start-link svg { transition: translate .28s var(--ease); }
  .start-link:hover { background-color: #f7fbff; box-shadow: inset 0 1px white, inset 0 -1px #cee0ff, 0 3px 20px #8cbbff30; }
  .start-link:hover svg { translate: 3px 0; }
  .start-link:active { background-color: #c6cfde; box-shadow: inset 0 1px 3px #091b4440; }
  @media (max-width: 1160px) {
    &:has(.prompt) { display: grid; width: fit-content; grid-template-columns: auto auto; row-gap: 4px; }
    .prompt + .cmd { grid-column: 1 / -1; justify-self: start; padding: 0; background: transparent; box-shadow: none; }
  }
  @media (max-width: 440px) {
    &:not(:has(.prompt)) { flex-direction: column; align-items: stretch; }
    > :is(a, button) { height: 44px; }
  }
  @media (max-width: 389px) {
    gap: 4px 8px;
    .start-link, .prompt { font-size: 13px; padding-inline: 10px; gap: 6px; }
  }
  @media (max-width: 344px) {
    gap: 4px 6px;
    .start-link, .prompt { padding-inline: 7px; gap: 4px; }
  }
}
</style>
