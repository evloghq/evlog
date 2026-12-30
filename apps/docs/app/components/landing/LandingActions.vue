<template>
  <div class="actions">
    <NuxtLink class="start-link plate open" to="/start/quick-start">
      <slot />
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5" /></svg>
    </NuxtLink>
    <LandingCommand />
  </div>
</template>

<style>
.lp .actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: fit-content;
  gap: 10px;
  font: 500 14px/20px var(--sans);
  white-space: nowrap;

  > :is(a, button) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    gap: 16px;
    padding: 0 16px 0 18px;
    letter-spacing: -.02em;
  }
  > :focus-visible { outline: 2px solid #90BAFF; outline-offset: 3px; }
  > :active { translate: 0 1px; transition-duration: 60ms; }
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
  svg :is(path, rect) { stroke-width: 1.35; }
  .start-link svg { transition: translate .28s var(--ease); }
  .start-link:hover svg { translate: 3px 0; }
  @media (max-width: 440px) {
    width: 100%;
    gap: 8px;
    font-size: 13px;
    > :is(a, button) { gap: 6px; padding: 0 10px 0 12px; }
  }
  @media (max-width: 374px) {
    grid-template-columns: 1fr;
  }
}
</style>
