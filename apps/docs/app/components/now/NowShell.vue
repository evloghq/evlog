<script setup lang="ts">
import '~/assets/css/landing.css'

const links = [
  { label: 'Docs', to: '/start/introduction' },
  { label: 'GitHub', to: 'https://github.com/evloghq/evlog' },
  { label: 'Changelog', to: '/now/changelog' },
  { label: 'RSS', to: '/now/rss.xml', external: true },
]

useHead({ link: [{ rel: 'alternate', type: 'application/rss+xml', title: 'evlog now', href: '/now/rss.xml' }] })
</script>

<template>
  <div class="docs-shell flex min-h-svh flex-col bg-default text-default">
    <!-- The header must stick to the page, not to this wrapper. Inline, because the landing's reset reverts utilities. -->
    <div class="lp" style="display: contents">
      <LandingHeader page="now" />
    </div>
    <main class="flex-1 overflow-x-clip">
      <div class="mx-auto w-full max-w-[79rem] px-5 pb-28 sm:px-8">
        <slot />
      </div>
    </main>
    <footer class="mx-auto w-full max-w-[79rem] px-5 sm:px-8">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-(--d-line) py-6 text-[13px] text-dimmed">
        <p class="mr-auto">
          By <a class="text-muted transition-colors hover:text-highlighted" href="https://hugorcd.com/">HugoRCD</a> and <a class="text-muted transition-colors hover:text-highlighted" href="https://github.com/evloghq/evlog/graphs/contributors">contributors</a>
        </p>
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          :external="link.external"
          class="py-1 transition-colors hover:text-highlighted"
        >
          {{ link.label }}
        </NuxtLink>
      </div>
    </footer>
  </div>
</template>
