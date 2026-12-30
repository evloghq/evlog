<script setup lang="ts">
const logos = [
  { name: 'Vercel', href: 'https://vercel.com', icon: 'i-custom:vercel', width: 92 },
  { name: 'Nuxt', href: 'https://nuxt.com', icon: 'i-custom:nuxt', width: 78 },
  { name: 'Prisma', href: 'https://www.prisma.io', icon: 'i-custom:prisma', width: 72 },
  { name: 'Adobe', href: 'https://www.adobe.com', icon: 'i-custom:adobe', width: 76 },
  { name: 'INTH', href: 'https://inth.com/', icon: 'i-custom:inth', width: 62 },
  { name: 'Databuddy', href: 'https://www.databuddy.cc', icon: 'i-custom:databuddy', width: 100 },
]
</script>

<template>
  <section class="wrap customers" data-section="landing-logos" aria-label="Companies using evlog">
    <p>Used by</p>
    <a
      v-for="logo in logos"
      :key="logo.name"
      :href="logo.href"
      :aria-label="logo.name"
      target="_blank"
      rel="noopener noreferrer"
    >
      <UIcon :name="logo.icon" mode="svg" :style="{ width: `${logo.width}px` }" aria-hidden="true" />
    </a>
  </section>
</template>

<style>
.lp .customers {
  display: flex;
  align-items: center;
  justify-content: space-between;
  column-gap: var(--sp20);
  max-width: 1040px;
  color: var(--fg-3);
  p { font: var(--t-code); white-space: nowrap; }
  a { display: grid; place-items: center; min-width: 0; height: var(--sp40); transition: color .2s var(--ease); }
  a:is(:hover, :focus-visible) { color: var(--fg); }
  svg { max-width: 100%; height: var(--sp24); }

  @media (min-width: 861px) {
    position: relative;
    margin-top: calc(-1 * var(--sp20));
  }

  @media (max-width: 680px) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    max-width: 440px;
    p { grid-column: 1 / -1; text-align: center; margin-bottom: var(--sp8); }
  }
}
</style>
