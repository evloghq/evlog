// @vitest-environment happy-dom
import { setImmediate } from 'node:timers/promises'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { h, inject, nextTick, onBeforeUpdate, reactive, ref } from 'vue'
import FrameworkTabs from '../app/components/content/FrameworkTabs.vue'
import DocsCodeActions from '../app/components/docs/DocsCodeActions.vue'
import DocsCodeGroup from '../app/components/docs/DocsCodeGroup.vue'
import DocsCopyButton from '../app/components/docs/DocsCopyButton.vue'
import DocsFrameworkSelect from '../app/components/docs/DocsFrameworkSelect.vue'
import DocsPre from '../app/components/docs/DocsPre.vue'
import DocsVersionSelect from '../app/components/docs/DocsVersionSelect.vue'
import { useDocsClipboard } from '../app/composables/useDocsClipboard'
import { frameworkPages, useFrameworkChoice } from '../app/composables/useFramework'
import { articleSection } from '../app/composables/usePageEngagement'
import { DOCS_CODE_GROUP } from '../app/utils/codeGroup'
import { menuActivation } from '../app/utils/menuActivation'
import { mount } from './mount'

const trackEvent = vi.fn()
const globals = { trackEvent, articleSection }
const components = { DocsCodeActions, DocsCopyButton, DocsFilename: () => null, DocsPmSwitch: () => null }

beforeEach(() => {
  trackEvent.mockClear()
  const imports = {
    inject, onBeforeUpdate, reactive, DOCS_CODE_GROUP, articleSection, trackEvent, useDocsClipboard,
    useFrameworkChoice, menuActivation, useState: () => ref(), useCookie: () => ref(), usePackageManager: () => ref('pnpm'),
  }
  for (const [name, value] of Object.entries(imports)) vi.stubGlobal(name, value)
})

afterEach(() => {
  delete document.documentElement.dataset.framework
  Reflect.deleteProperty(document, 'execCommand')
})

it('only counts a successful write, including a fallback after a failed attempt', async () => {
  const fallback = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  Object.assign(document, { execCommand: fallback })
  const denied = new DOMException('Denied', 'NotAllowedError')
  vi.spyOn(navigator.clipboard, 'write').mockRejectedValue(denied)
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(denied)
  const root = mount(DocsPre, { code: 'private', language: 'ts' }, components, globals)
  const button = root.querySelector('button')!
  button.click()
  await setImmediate()
  expect(fallback).toHaveBeenCalledWith('copy')
  expect(trackEvent).not.toHaveBeenCalled()
  expect(button.getAttribute('aria-label')).toBe('Copy')
  button.click()
  await setImmediate()
  expect(button.getAttribute('aria-label')).toBe('Copied')
  expect(trackEvent.mock.calls).toEqual([['code_copied', { language: 'ts' }]])
})

function examples() {
  return [h('pre', { filename: 'Nuxt', language: 'ts' }, 'first'), h('pre', { filename: 'Any frontend', language: 'js' }, 'second')]
}

it('counts a code group switch once and copies the newly selected example', async () => {
  const root = mount(() => h('article', [h('h2', { id: 'setup' }), h(DocsCodeGroup, {}, examples)]), {}, components, globals)
  const tab = root.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]!
  tab.click()
  await nextTick()
  tab.click()
  root.querySelector<HTMLButtonElement>('[aria-label=Copy]')!.click()
  await setImmediate()
  expect(await navigator.clipboard.readText()).toBe('second')
  expect(trackEvent.mock.calls).toEqual([
    ['example_tab_changed', { source: 'code_group', section: 'setup', tab: 2 }],
    ['code_copied', { language: 'js', section: 'setup' }],
  ])
})

it('attributes the first visible fence on hydration and keeps a generic tab choice local', async () => {
  vi.stubGlobal('useNuxtApp', () => ({ isHydrating: true }))
  vi.stubGlobal('useHead', vi.fn())
  vi.stubGlobal('DOCS_PAGE', Symbol())
  const root = mount(() => h(FrameworkTabs, {}, examples), {}, {
    ...components,
    LazyUSelectMenu: (_, { emit }) => h('button', { onClick() {
      emit('update:open', true)
      emit('update:modelValue', '1')
    } }),
  }, globals)
  const first = root.querySelector('.d-resize [data-first]')!
  Object.defineProperty(first, 'offsetParent', { value: root })
  root.querySelector<HTMLButtonElement>('[aria-label=Copy]')!.click()
  await setImmediate()
  expect(await navigator.clipboard.readText()).toBe('first')
  root.querySelector('button')!.click()
  await nextTick()
  expect(trackEvent.mock.calls).toEqual([
    ['code_copied', { language: 'ts', framework: 'nuxt' }],
    ['framework_picker_opened', { source: 'example' }],
    ['example_tab_changed', { source: 'framework', tab: 2 }],
  ])
})

it('counts opening, changing and clearing the sidebar choice without counting reselection', async () => {
  vi.stubGlobal('useRoute', () => ({ path: '/guide' }))
  vi.stubGlobal('useDocsContent', () => ref({ routeBase: '' }))
  vi.stubGlobal('frameworkPages', frameworkPages)
  vi.stubGlobal('prefixLink', (path: string) => path)
  const root = mount(DocsFrameworkSelect, {}, {
    USelectMenu: (_, { emit, slots }) => h('div', [
      h('button', { onClick: () => emit('update:open', true) }),
      h('button', { onClick: () => emit('update:modelValue', 'nuxt') }),
      slots['content-bottom']?.(),
    ]),
  })
  root.querySelector('button')!.click()
  await nextTick()
  const option = root.querySelectorAll('button')[1]!
  option.click()
  await nextTick()
  option.click()
  root.querySelectorAll('button')[2]!.click()
  await nextTick()
  expect(trackEvent.mock.calls).toEqual([
    ['framework_picker_opened', { source: 'sidebar' }],
    ['framework_changed', { source: 'sidebar', framework: 'nuxt' }],
    ['framework_changed', { source: 'sidebar', framework: 'all' }],
  ])
})

it('distinguishes switching versions from selecting the current version', () => {
  vi.stubGlobal('useDocsVersions', () => ({ versions: [{ id: 'v2' }, { id: 'v3' }], items: ref([{ current: true }, { current: false }]) }))
  const root = mount(DocsVersionSelect, {}, {
    UDropdownMenu: ({ items }, { emit }) => h('button', { onClick() {
      emit('update:open', true)
      items[0].onSelect()
      items[1].onSelect()
      emit('update:open', false)
    } }),
  }, globals)
  root.querySelector('button')!.click()
  expect(trackEvent.mock.calls).toEqual([
    ['docs_version_picker_opened'],
    ['docs_version_selected', { version: 'v2', current: true }],
    ['docs_version_selected', { version: 'v3', current: false }],
  ])
})
