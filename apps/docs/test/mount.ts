import { afterEach, vi } from 'vitest'
import type { App, Component } from 'vue'
import { computed, createApp, h, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue'

let app: App | undefined

export function unmount() {
  app?.unmount()
  app = undefined
}

afterEach(() => {
  unmount()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// Nuxt auto-imports these in the app. Vitest compiles the same components without starting Nuxt.
export function mount(component: Component, props = {}, components: Record<string, Component> = {}, globals = {}) {
  const imports = { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef, watch }
  for (const [name, value] of Object.entries(imports)) vi.stubGlobal(name, value)
  app = createApp(component, props)
  Object.assign(app.config.globalProperties, globals)
  app.component('UIcon', () => null)
  app.component('NuxtLink', (props, { slots }) => h('a', { href: props.to }, slots.default?.()))
  for (const [name, child] of Object.entries(components)) app.component(name, child)
  const root = document.body.appendChild(document.createElement('div'))
  app.mount(root)
  return root
}
