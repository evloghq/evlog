// @vitest-environment happy-dom
import { setImmediate } from 'node:timers/promises'
import { useKbd } from '@nuxt/ui/composables/useKbd'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import LandingCommand from '../app/components/landing/LandingCommand.vue'
import LandingCore from '../app/components/landing/LandingCore.vue'
import LandingHeader from '../app/components/landing/LandingHeader.vue'
import LandingHero from '../app/components/landing/LandingHero.vue'
import LandingReader from '../app/components/landing/LandingReader.vue'
import LandingStrands from '../app/components/landing/LandingStrands.vue'
import { createStrands } from '../app/utils/landing/gpu'
import { rootVersion } from '../app/utils/versions'
import { mount, unmount } from './mount'

vi.mock('../app/utils/landing/gpu', () => ({ createStrands: vi.fn() }))

it('tracks deliberate example and view changes without counting the default example', async () => {
  const track = vi.fn()
  vi.stubGlobal('trackEvent', track)
  vi.stubGlobal('configuredVersions', () => [{ id: 'v2', label: 'v2' }])
  const root = mount(LandingHero, {}, { LandingActions: () => null })
  await nextTick()
  expect(track).not.toHaveBeenCalled()
  root.querySelector<HTMLButtonElement>('.modes button:last-child')!.click()
  await nextTick()
  root.querySelector<HTMLButtonElement>('[aria-label="Next example"]')!.click()
  await nextTick()
  expect(track.mock.calls).toEqual([
    ['landing_example_changed', { action: 'switch_view', example: '#core', view: 'code' }],
    ['landing_example_changed', { action: 'select', example: '#errors', view: 'code' }],
  ])
})

it('counts each change between HTTP status and the wide event', async ({ onTestFinished }) => {
  Object.assign(document, { fonts: { ready: Promise.resolve() } })
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'fonts')
  })
  const track = vi.fn()
  vi.stubGlobal('trackEvent', track)
  const root = mount(LandingCore, {}, { LandingTopic: () => null })
  for (const button of root.querySelectorAll<HTMLButtonElement>('.lookup button')) {
    button.click()
    await nextTick()
  }
  expect(track.mock.calls).toEqual([
    ['landing_comparison_changed', { view: 'http_status' }],
    ['landing_comparison_changed', { view: 'wide_event' }],
  ])
})

describe('setup prompt', () => {
  it.each([
    { prerelease: false, command: 'npx evlog init --json' },
    { prerelease: true, command: 'npx evlog@beta init --json' },
  ])('offers the same prompt on clipboard denial and retry: $command', async ({ prerelease, command }) => {
    vi.useFakeTimers()
    vi.stubGlobal('configuredVersions', () => [{ prerelease: !prerelease, url: 'https://other.example' }, { prerelease }])
    vi.stubGlobal('rootVersion', rootVersion)
    const write = vi.spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
      .mockResolvedValue(undefined)
    const manual = vi.fn()
    vi.stubGlobal('prompt', manual)
    const track = vi.fn()
    vi.stubGlobal('trackEvent', track)
    const root = mount(LandingCommand)
    root.dataset.section = 'landing-hero'
    const button = root.querySelector('button')!
    const status = root.querySelector('[role=status]')!
    const prompt = button.dataset.copy
    expect(prompt).toContain(`\`${command}\``)
    button.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(write).toHaveBeenCalledWith(prompt)
    expect(manual).toHaveBeenCalledWith(expect.stringContaining('Copy'), prompt)
    expect(status.textContent).toBe('')

    button.click()
    await vi.advanceTimersByTimeAsync(0)
    expect(write).toHaveBeenNthCalledWith(2, prompt)
    expect(manual).toHaveBeenCalledOnce()
    expect(track.mock.calls).toEqual([
      ['setup_prompt_fallback', { section: 'landing-hero' }],
      ['prompt_used', { action: 'copy', section: 'landing-hero' }],
    ])
    expect(status.textContent).toBe('Copied')
    await vi.advanceTimersByTimeAsync(1600)
    expect(status.textContent).toBe('')
  })
})

describe('hero announcement', () => {
  const beta = { id: 'v3', label: 'v3', badge: 'beta', home: '/start/introduction', prerelease: true }

  it('links to the beta docs above the headline on the stable site', () => {
    vi.stubGlobal('configuredVersions', () => [{ id: 'v2', label: 'v2' }, { ...beta, url: 'https://v3.evlog.dev' }])
    const root = mount(LandingHero, {}, { LandingActions: () => null })
    const link = root.querySelector('h1')!.previousElementSibling
    expect(link?.getAttribute('href')).toBe('https://v3.evlog.dev/start/introduction')
    expect(link?.textContent?.trim()).toBe('v3 beta Read the docs')
  })

  it('omits the beta link on the beta deployment', () => {
    vi.stubGlobal('configuredVersions', () => [beta, { id: 'v2', label: 'v2', url: 'https://www.evlog.dev' }])
    const root = mount(LandingHero, {}, { LandingActions: () => null })
    expect(root.querySelector('h1')!.previousElementSibling).toBeNull()
  })
})

describe('use cases menu', () => {
  function menu() {
    vi.useFakeTimers()
    const open = ref(false)
    vi.stubGlobal('useContentSearch', () => ({ open }))
    vi.stubGlobal('useKbd', useKbd)
    const section = document.body.appendChild(document.createElement('section'))
    section.id = 'core'
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, innerHeight))
    const root = mount(LandingHeader, {}, { LandingStrands: () => null })
    const details = root.querySelector('details')!
    const point = (type: string) => details.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse' }))
    return { details, point, open }
  }

  it('cancels a brief hover and keeps the menu open when the pointer returns', () => {
    const { details, point } = menu()
    point('pointerenter')
    vi.advanceTimersByTime(119)
    expect(details.open).toBe(false)
    point('pointerleave')
    vi.advanceTimersByTime(200)
    expect(details.open).toBe(false)
    point('pointerenter')
    vi.advanceTimersByTime(120)
    expect(details.open).toBe(true)
    point('pointerleave')
    vi.advanceTimersByTime(179)
    point('pointerenter')
    vi.advanceTimersByTime(180)
    expect(details.open).toBe(true)
    point('pointerleave')
    vi.advanceTimersByTime(180)
    expect(details.open).toBe(false)
  })

  it('restores focus on Escape and search, but lets focus leave the menu', async () => {
    const { details, open } = menu()
    const summary = details.querySelector('summary')!
    const link = details.querySelector('a')!
    const outside = document.body.appendChild(document.createElement('button'))
    for (const action of ['escape', 'tab', 'search']) {
      details.open = true
      link.focus()
      expect(document.activeElement).toBe(link)
      if (action === 'escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      if (action === 'tab') outside.focus()
      if (action === 'search') open.value = true
      await nextTick()
      expect(details.open).toBe(false)
      expect(document.activeElement).toBe(action === 'tab' ? outside : summary)
    }
  })
})

it('ignores a cancelled fade and keeps the same figure in view on the next mode change', async () => {
  const track = vi.fn()
  vi.stubGlobal('trackEvent', track)
  document.body.innerHTML = '<div class="lp"><main><section data-section="landing-ai" class="sec" style="scroll-margin-top: 56px"><div class="fig"></div></section></main></div>'
  const figure = document.querySelector<HTMLElement>('.fig')!
  let top = 180
  vi.stubGlobal('scrollY', 500)
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000)
  vi.spyOn(figure, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, top, 400, 240))
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const pending = Promise.withResolvers<void>()
  const cancel = vi.fn()
  const animate = vi.fn(() => ({ finished: pending.promise, cancel }))
  Object.assign(figure, { animate })
  const update = vi.fn(() => {
    top = 110
  })
  const input = mount(LandingReader, { modelValue: true, 'onUpdate:modelValue': update }).querySelector('input')!
  function select(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input'))
  }
  select('0')
  expect(animate).toHaveBeenCalledOnce()
  select('1')
  expect(cancel).toHaveBeenCalledOnce()
  pending.resolve()
  await setImmediate()
  expect(update).not.toHaveBeenCalled()
  expect(scroll).not.toHaveBeenCalled()
  select('0')
  await setImmediate()
  expect(update.mock.calls).toEqual([[false]])
  expect(track.mock.calls).toEqual([['landing_mode_changed', { mode: 'guided', section: 'landing-ai' }]])
  expect(input.getAttribute('aria-valuetext')).toBe('Guided')
  expect(scroll).toHaveBeenCalledWith({ top: 430, behavior: 'instant' })
})

it.each(['before', 'after'])('disposes the menu renderer once when unmounted %s initialization completes', async (when) => {
  vi.stubGlobal('navigator', { gpu: {} })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private notify: (entries: { time: number, isIntersecting: boolean }[]) => void) {}
    observe() {
      this.notify([{ time: 1, isIntersecting: true }])
    }

    disconnect() {}
  })
  const renderer = { render: vi.fn(), dispose: vi.fn() }
  const pending = Promise.withResolvers<typeof renderer>()
  vi.mocked(createStrands).mockReturnValueOnce(pending.promise)
  const root = mount(LandingStrands)
  await nextTick()
  await vi.dynamicImportSettled()
  expect(createStrands).toHaveBeenCalledWith(root.querySelector('canvas'), expect.any(Function))
  if (when === 'before') unmount()
  pending.resolve(renderer)
  await setImmediate()
  if (when === 'after') {
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(renderer.dispose).not.toHaveBeenCalled()
    unmount()
  } else {
    expect(renderer.render).not.toHaveBeenCalled()
  }
  expect(renderer.dispose).toHaveBeenCalledOnce()
})
