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
// The logo leads to the site's landing; on a mounted version or a prerelease or archived site, which have none, to the version's first page.
const home = computed(() => content.value.routeBase || current.value?.prerelease || current.value?.archived ? prefixLink(current.value?.home ?? '/', content.value.routeBase) : '/')
const menuOpen = ref(false)
const { open: searching } = useContentSearch()
const focus = useFocusReading()
const shortcutsOpen = useShortcutsModal()

watch([() => route.path, searching], () => {
  menuOpen.value = false
})

// Below `lg` the open menu covers the page, so the page behind it takes no focus and no scroll.
const narrow = useMediaQuery('(max-width: 1023px)')
const covering = computed(() => menuOpen.value && narrow.value)
const toggle = useTemplateRef<HTMLElement>('toggle')

function dismiss() {
  if (covering.value) {
    menuOpen.value = false
    toggle.value?.focus()
    return
  }
  if (focus.value) focus.value = false
}
</script>

<template>
  <div
    class="docs-shell min-h-svh bg-default text-default"
    :data-covered="covering || undefined"
    :data-focus="focus || undefined"
    @keydown.esc="dismiss"
  >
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
      <div id="docs-mobile-actions" class="ml-auto flex items-center inert:invisible" :inert="covering">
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
        :inert="focus && !narrow"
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

        <div class="hidden shrink-0 items-center justify-between border-t border-(--d-line) px-6 py-2.5 text-[12px] text-dimmed lg:flex">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-(--d-r-sm) px-1 py-0.5 transition-colors duration-150 hover:text-highlighted"
            aria-label="Keyboard shortcuts"
            @click="shortcutsOpen = true"
          >
            <kbd class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 font-mono text-[11px] ring-1 ring-(--d-line-strong) ring-inset">?</kbd>
            <span>Shortcuts</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-(--d-r-sm) px-1 py-0.5 transition-colors duration-150 hover:text-highlighted"
            :aria-pressed="focus"
            title="Toggle focus mode (F)"
            @click="focus = !focus"
          >
            <span>Focus</span>
            <kbd class="grid h-[18px] min-w-[18px] place-items-center rounded-(--d-r-sm) px-1 font-mono text-[11px] ring-1 ring-(--d-line-strong) ring-inset">F</kbd>
          </button>
        </div>
      </aside>
    </div>
    <ClientOnly>
      <LazyDocsShortcutsModal />
    </ClientOnly>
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

@media (min-width: 1024px) {
  .docs-menu {
    transition: width 260ms var(--d-ease), opacity 200ms var(--d-ease), border-color 200ms var(--d-ease);
  }

  .docs-shell[data-focus] .docs-menu {
    width: 0;
    opacity: 0;
    overflow: hidden;
    border-right-color: transparent;
    pointer-events: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .docs-menu {
    transition: none;
  }
}

:global(html:has(.docs-shell[data-covered])) {
  overflow: hidden;
}
</style>
