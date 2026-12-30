<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import wordmark from '~/assets/brand/evlog-dark.svg?raw'
import icon from '~~/public/favicon.svg?raw'

defineOptions({ inheritAttrs: false })
defineProps<{ to: string }>()

const link = useTemplateRef('link')
const open = ref(false)
// The menu only opens on right-click, so it mounts then and not while the page hydrates.
const mounted = ref(false)
const { copy, copied, text } = useDocsClipboard()

function openMenu() {
  mounted.value = true
  open.value = true
  trackEvent('logo_menu_opened')
}

function asset(label: string, name: string, svg: string) {
  return {
    label,
    svg,
    slot: 'asset' as const,
    // The menu stays open to show that the copy worked.
    onSelect: async (event: Event) => {
      event.preventDefault()
      if (await copy(svg)) trackEvent('logo_asset_copied', { asset: name })
    },
  }
}

const items = [
  [asset('Copy wordmark', 'wordmark', wordmark), asset('Copy icon', 'icon', icon)],
  [
    {
      label: 'Download brand assets',
      icon: 'i-lucide-download',
      to: '/evlog-brand-assets.zip',
      download: 'evlog-brand-assets.zip',
      external: true,
      onSelect: () => trackEvent('logo_assets_downloaded'),
    }
  ],
] satisfies DropdownMenuItem[][]
</script>

<template>
  <NuxtLink
    ref="link"
    :to
    aria-label="evlog home"
    v-bind="$attrs"
    @contextmenu.prevent="openMenu"
  >
    <slot />
  </NuxtLink>

  <UDropdownMenu
    v-if="mounted"
    v-model:open="open"
    :items
    :modal="false"
    :content="{ reference: link?.$el, align: 'start', sideOffset: 10, onEscapeKeyDown: () => link?.$el.focus() }"
    :ui="{
      content: 'logo-menu z-50 w-76 overflow-visible rounded-none bg-transparent shadow-none ring-0',
      viewport: 'divide-y-0',
      group: 'p-2 first:grid first:grid-cols-2 first:gap-2',
      item: 'items-center rounded-none p-0 text-[13px]/5 text-muted before:hidden',
    }"
  >
    <template #asset="{ item }">
      <span class="flex w-full flex-col">
        <span class="logo-menu-tile" aria-hidden="true">
          <EvlogLogo v-if="item.svg === wordmark" class="h-7 w-auto text-highlighted" />
          <img v-else src="/favicon.svg" alt="" width="44" height="44">
        </span>
        <span class="px-1 pt-2 pb-1 transition-colors duration-150 group-data-highlighted:text-highlighted" aria-live="polite">
          {{ copied && text === item.svg ? 'Copied as SVG' : item.label }}
        </span>
      </span>
    </template>
  </UDropdownMenu>
</template>

<style>
/* Every nested part keeps the menu's 45 degree corner, cut parallel to it so the gap stays even. */
.logo-menu, .logo-menu-tile { --cut: calc(12px * .7071); --face: #111214; --edge: var(--d-line); isolation: isolate; }
.logo-menu { filter: drop-shadow(0 16px 28px #000c); }
.logo-menu::before, .logo-menu-tile {
  border: var(--hair) solid transparent;
  background:
    linear-gradient(135deg, transparent calc(var(--cut) - 0.4142 * var(--hair) - .25px), var(--face) calc(var(--cut) - 0.4142 * var(--hair) + .25px)) padding-box,
    linear-gradient(var(--edge), var(--edge)) border-box;
  mask: linear-gradient(135deg, transparent calc(var(--cut) - .25px), black calc(var(--cut) + .25px)) 0 0 / calc(100% + 2px) calc(100% + 2px) border-box;
}
.logo-menu::before { content: ""; position: absolute; z-index: -1; inset: 0; }
.logo-menu [role='group'] + [role='group'] { border-top: var(--hair) solid var(--d-line); margin-inline: var(--hair); }
.logo-menu [role='group'] + [role='group'] [role='menuitem'] { padding: 8px 10px; gap: 10px; }
.logo-menu [role='group'] + [role='group'] [role='menuitem'][data-highlighted] { background: #1e2023; color: var(--ui-text-highlighted); }
.logo-menu-tile {
  --cut: calc((12px - .586 * 8px) * .7071);
  --face: #0a0a0b;
  display: grid;
  place-items: center;
  height: 72px;
}
.logo-menu [data-highlighted] .logo-menu-tile { --face: #1a1c1f; --edge: var(--rim); }
</style>
