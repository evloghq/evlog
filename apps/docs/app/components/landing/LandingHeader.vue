<script setup lang="ts">
import { onClickOutside, onKeyStroke, useTimeoutFn } from '@vueuse/core'
import { version } from 'evlog/package.json'
import { examples } from '~/utils/landing/examples'

defineProps<{ page?: 'now' }>()

const links = [
  { label: 'Docs', to: '/start/introduction' },
  { label: 'Integrations', to: '/integrate/overview' },
  { label: 'CLI', to: '/cli/overview' },
  { label: 'Now', to: '/now' },
]
const { open: search } = useContentSearch()
const { getKbdKey } = useKbd()
const menu = useTemplateRef<HTMLDetailsElement>('menu')
const strands = useTemplateRef('strands')
const active = ref<keyof typeof examples>()
const selected = ref<keyof typeof examples>()
const preview = computed(() => examples[selected.value ?? active.value ?? 'core'])

// Scrolling behind the menu must not switch the example someone is reading.
function syncSection() {
  if (!menu.value?.open) return
  const y = window.innerHeight / 3
  active.value = (Object.keys(examples) as (keyof typeof examples)[]).find((id) => {
    const { top, bottom } = document.getElementById(id)!.getBoundingClientRect()
    return top <= y && bottom > y
  })
}

const opening = useTimeoutFn(() => {
  menu.value!.open = true
}, 120, { immediate: false })
const closing = useTimeoutFn(closeMenu, 180, { immediate: false })

function enter(event: PointerEvent) {
  closing.stop()
  if (event.pointerType === 'mouse' && !menu.value!.open) opening.start()
}

function leave(event: PointerEvent) {
  opening.stop()
  if (event.pointerType === 'mouse' && !menu.value!.matches(':has(:focus-visible)')) closing.start()
}

function closeMenu() {
  opening.stop()
  closing.stop()
  menu.value!.open = false
  selected.value = undefined
}

function leaveMenu(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !menu.value!.contains(event.relatedTarget)) closeMenu()
}

function dismissMenu() {
  opening.stop()
  if (!menu.value?.open) return
  const restoreFocus = menu.value.contains(document.activeElement)
  closeMenu()
  if (restoreFocus) menu.value!.querySelector('summary')!.focus()
}

onKeyStroke('Escape', dismissMenu)
// Search restores focus to the element active when it opens. Menu links disappear.
watch(search, (open) => {
  if (open) dismissMenu()
})

onClickOutside(menu, closeMenu)

// On the landing, a link to "/" does not navigate.
function toTop() {
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <header class="mast" data-section="landing-header">
    <nav class="wrap" aria-label="Main">
      <div class="identity">
        <LogoMenu class="brand" to="/" @click="page || toTop()">
          <EvlogLogo />
        </LogoMenu>
        <NuxtLink class="version" to="/now/changelog">
          v{{ version }}
        </NuxtLink>
      </div>
      <div class="routes">
        <details
          v-if="!page"
          ref="menu"
          @toggle="syncSection"
          @pointerenter="enter"
          @pointerleave="leave"
          @focusout="leaveMenu"
          @focusin="closing.stop()"
        >
          <summary @click="opening.stop(); selected = undefined">
            Use cases
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
          </summary>
          <div class="directory pop" @pointermove="strands?.follow($event)">
            <div class="cases">
              <a
                v-for="(example, id) in examples"
                :key="id"
                :href="`#${id}`"
                :aria-current="active === id ? 'location' : undefined"
                :aria-describedby="`answer-${id}`"
                :class="{ highlighted: preview === example }"
                @pointerenter="selected = id"
                @focus="selected = id"
                @click="closeMenu"
              >
                {{ example.useCase }}
                <span :id="`answer-${id}`" hidden>{{ example.answer }}</span>
              </a>
            </div>
            <div class="answer" aria-hidden="true">
              <div>
                <p>{{ preview.name }}</p>
                <p>{{ preview.answer }}</p>
              </div>
              <LandingStrands ref="strands" />
              <pre><code v-for="(line, index) in preview.evidence" :key="index">{{ line }}</code></pre>
            </div>
            <div class="shortcuts">
              <NuxtLink v-for="link in links" :key="link.to" :to="link.to" prefetch-on="interaction" @click="closeMenu">
                {{ link.label }}
              </NuxtLink>
            </div>
          </div>
        </details>
        <NuxtLink v-for="link in links" :key="link.to" :to="link.to" :aria-current="page && link.to === `/${page}` ? 'page' : undefined" prefetch-on="interaction">
          {{ link.label }}
        </NuxtLink>
      </div>
      <div class="tools">
        <button type="button" aria-label="Search docs" title="Search docs" @click="search = true">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.75" /><path d="m10.5 10.5 3 3" /></svg>
          <kbd aria-hidden="true">{{ getKbdKey('meta') }} K</kbd>
        </button>
        <a href="https://github.com/evloghq/evlog" aria-label="GitHub">
          <UIcon name="i-simple-icons-github" mode="svg" />
        </a>
      </div>
    </nav>
  </header>
</template>

<style>
.lp .mast {
  position: sticky;
  top: 0;
  z-index: 10;
  margin-bottom: calc(-1 * var(--nav-height));
  color: #C2C7D0;
  font: var(--t-ui);
  letter-spacing: -.015em;

  &::after {
    content: '';
    position: absolute;
    inset: 0 0 -24px;
    pointer-events: none;
    background: linear-gradient(var(--ground), #08080af7 48%, #08080adc 65%, transparent);
  }
  nav { position: relative; z-index: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: var(--nav-height); }
  .identity, .routes, .tools, summary, a, button { display: flex; align-items: center; }
  a, summary, button { min-height: 40px; transition: color .18s, background-color .18s; }
  a:hover, summary:hover, button:hover, details[open] summary, [aria-current=page] { color: white; }
  .brand svg { display: block; height: 29px; width: auto; }
  .identity { align-items: center; gap: 11px; justify-self: start; }
  .identity .brand { display: flex; align-items: center; }
  .version { color: #979FAB; font: 11px var(--mono); letter-spacing: 0; }
  .routes { gap: 24px; }
  details { padding-block: 6px; }
  summary { gap: 5px; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary svg, button svg { width: 16px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
  svg :is(circle, path) { stroke-width: 1.4; }
  summary svg { width: 14px; color: #A2ADBF; transition: rotate .22s var(--ease); }
  details[open] summary svg { rotate: 180deg; }
  .tools { gap: 12px; justify-self: end; }
  .tools a { justify-content: center; width: 32px; margin-right: -7px; }
  .tools a svg { width: 18px; height: 18px; }
  button { gap: 7px; color: #B2B9C5; }
  button svg { width: 18px; }
  kbd { padding: 0 5px; font: 400 11px/18px var(--sans); box-shadow: inset 0 0 0 var(--hair) var(--edge); }
  .directory {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    position: absolute;
    left: 50%;
    top: calc(50% + 26px);
    translate: -50% 0;
    width: min(552px, 100% - 24px);
    max-height: calc(100dvh - var(--nav-height) - 12px);
    overflow: auto;
    overscroll-behavior: contain;
    padding: 8px;
  }
  .cases a { min-height: 38px; padding: 8px 12px; outline-offset: -1px; transition: none; }
  .cases [aria-current] { color: #A9CAFE; }
  .cases .highlighted { background: #1E2023; color: white; }
  .cases a:first-child { clip-path: polygon(9.3px 0, 100% 0, 100% 100%, 0 100%, 0 9.3px); }
  .answer {
    position: relative;
    display: grid;
    grid-template-rows: 124px 1fr auto;
    padding: 20px 18px 10px;
    overflow: hidden;
    background: #0B0C0D;
    box-shadow: inset 0 0 0 var(--hair) var(--edge);
  }
  .answer::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(#FFFFFF1F .65px, transparent .9px) center / 6px 6px;
    mask-image: linear-gradient(transparent 32%, black 54%, transparent 76%);
  }
  .answer p:first-child { color: var(--fg); font: 500 19px/24px var(--sans); letter-spacing: -.035em; }
  .answer p + p { margin-top: 12px; line-height: 22px; }
  .answer pre {
    margin-inline: -8px;
    padding: 10px 12px;
    background: var(--surface-2);
  }
  .answer code { display: block; font: 12px/22px var(--mono); color: #A7B2C4; }
  .answer code:first-child { color: #ABCBFE; }
  .shortcuts { display: none; }
  @media (max-width: 960px) {
    kbd { display: none; }
    button { justify-content: center; }
    .tools { gap: 2px; }
    .tools :is(a, button) { width: 40px; min-height: 40px; }
  }
  @media (max-width: 640px) {
    nav { grid-template-columns: 1fr auto auto; gap: 12px; }
    .identity { gap: 7px; }
    .routes > a { display: none; }
    .routes > a:first-child, .routes > a:first-child ~ a:last-child { display: flex; }
    .directory { display: block; width: calc(100% - 2 * var(--pad)); max-width: 440px; }
    .answer { display: none; }
    .cases a { min-height: 44px; }
    .cases .highlighted:not(:hover, :focus-visible) { background: none; color: inherit; }
    .shortcuts { display: flex; justify-content: space-around; margin-top: 5px; padding-top: 4px; border-top: var(--hair) solid var(--rule-2); }
  }
  @media (max-width: 359px) {
    .identity .version { display: none; }
  }
}
</style>
