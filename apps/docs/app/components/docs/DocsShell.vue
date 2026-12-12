<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'

const mobileVersion = menuActivation()
const desktopVersion = menuActivation()
const framework = menuActivation()

const route = useRoute()
const content = useDocsContent()
const { current } = useDocsVersions()
const openings = useDocsOpenings(inject(DOCS_PREFETCH, undefined))
if (openings.cancel) onScopeDispose(useRouter().beforeEach(openings.cancel))
provide(DOCS_OPENINGS, openings)
provide('docs-sidebar', useDocsSidebar())
// The app's own logo leads to the site's landing; a mounted version's, to that version's first page.
const home = computed(() => content.value.routeBase ? prefixLink(current.value?.home ?? '/', content.value.routeBase) : '/')
const menuOpen = ref(false)
const { open: searching } = useContentSearch()

watch([() => route.path, searching], () => {
  menuOpen.value = false
})

// Below `lg` the open menu covers the page, so the page behind it takes no focus and no scroll.
const narrow = useMediaQuery('(max-width: 1023px)')
const covering = computed(() => menuOpen.value && narrow.value)
const toggle = useTemplateRef<HTMLElement>('toggle')

function dismiss() {
  if (!covering.value) return
  menuOpen.value = false
  toggle.value?.focus()
}
</script>

<template>
  <div class="docs-shell min-h-svh bg-default text-default" :data-covered="covering || undefined" @keydown.esc="dismiss">
    <header
      class="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-(--d-line) pr-2.5 pl-5 max-[359px]:pl-3 lg:hidden"
      :class="covering ? 'bg-default' : 'bg-default/85 backdrop-blur-md'"
    >
      <div class="flex items-center gap-3 max-[359px]:gap-1.5" v-on="mobileVersion.events">
        <NuxtLink :to="home" aria-label="evlog home" class="rounded-(--d-r-sm)">
          <DocsLogo />
        </NuxtLink>
        <LazyDocsVersionSelect align="start" hydrate-on-interaction @hydrated="mobileVersion.hydrated" />
      </div>
      <div id="docs-mobile-actions" class="d-xfade ml-auto flex items-center" :data-on="!covering" :inert="covering">
        <DocsSearchButton compact />
      </div>
      <button
        ref="toggle"
        type="button"
        class="d-stack h-9 w-14 place-items-center rounded-(--d-r-md) text-[14px] text-muted transition-[color,background-color,transform] duration-150 hover:bg-(--d-raised-strong) hover:text-highlighted motion-safe:active:scale-[0.97]"
        :aria-expanded="menuOpen"
        :aria-label="menuOpen ? 'Close' : 'Menu'"
        aria-controls="docs-menu"
        @click="menuOpen = !menuOpen"
      >
        <Transition name="d-swap">
          <span :key="String(menuOpen)">{{ menuOpen ? 'Close' : 'Menu' }}</span>
        </Transition>
      </button>
      <span aria-hidden="true" class="docs-progress" />
    </header>

    <div class="flex w-full">
      <main class="min-w-0 flex-1 overflow-x-clip lg:order-2" :inert="covering">
        <slot />
      </main>

      <aside
        id="docs-menu"
        class="docs-menu fixed inset-x-0 top-14 bottom-0 z-30 flex flex-col bg-default lg:sticky lg:top-0 lg:order-1 lg:z-auto lg:h-svh lg:w-[17rem] lg:shrink-0 lg:border-r lg:border-(--d-line)"
        :data-open="menuOpen"
      >
        <!-- As tall as the page's top bar, so one hairline runs across the whole window. -->
        <div class="hidden h-14 shrink-0 items-center justify-between border-b border-(--d-line) px-6 lg:flex" v-on="desktopVersion.events">
          <NuxtLink :to="home" aria-label="evlog home" class="rounded-(--d-r-sm)">
            <DocsLogo />
          </NuxtLink>
          <LazyDocsVersionSelect hydrate-on-interaction @hydrated="desktopVersion.hydrated" />
        </div>

        <div class="shrink-0 px-5 pt-4 lg:px-6">
          <!-- -mx-2.5 lines both controls up with the sidebar's highlight. -->
          <div class="d-controls -mx-2.5 flex flex-col gap-1" v-on="framework.events">
            <DocsSearchButton />
            <LazyDocsFrameworkSelect v-if="current?.guided" hydrate-on-interaction @hydrated="framework.hydrated" />
          </div>
        </div>

        <div class="d-scroll min-h-0 flex-1 px-5 pt-5 pb-6 lg:px-6">
          <DocsSidebar />
        </div>
      </aside>
    </div>
    <Teleport v-for="entry in openings.entries" :key="entry.key" :to="entry.target">
      <DocsMarkdown :parts="entry.parts" :complete="entry.complete.value" />
    </Teleport>
  </div>
</template>

<style scoped>
@media (max-width: 1023px) {
  .docs-menu[data-open='false'] {
    pointer-events: none;
    visibility: hidden;
    opacity: 0;
    transform: translateY(-6px);
  }
}

/* Animate entry only. The new article must be visible as soon as it paints. */
@media (max-width: 1023px) and (prefers-reduced-motion: no-preference) {
  .docs-menu[data-open='true'] {
    transition: opacity 200ms var(--d-ease), transform 200ms var(--d-ease);
  }
}

:global(html:has(.docs-shell[data-covered])) {
  overflow: hidden;
}
</style>
