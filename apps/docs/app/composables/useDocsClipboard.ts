import { createSharedComposable, useTimeoutFn } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

const useWriter = createSharedComposable(() => {
  const owner = shallowRef<symbol>()
  const { start } = useTimeoutFn(() => {
    owner.value = undefined
  }, 1500, { immediate: false })
  return { owner, text: shallowRef(''), start }
})

// VueUse's useClipboard marks the copy successful even when execCommand returns false.
function fallbackCopy(value: string) {
  if (!document.execCommand) return false
  const focused = document.activeElement
  const input = document.createElement('textarea')
  input.className = 'ph-no-capture ph-mask'
  input.value = value
  input.readOnly = true
  input.style.cssText = 'position:fixed;top:0;left:-9999px'
  document.body.append(input)
  try {
    input.select()
    return document.execCommand('copy')
  } finally {
    input.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}

export function useDocsClipboard() {
  const writer = useWriter()
  const id = Symbol()
  const copied = computed(() => writer.owner.value === id)

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      if (!fallbackCopy(value)) {
        if (copied.value) writer.owner.value = undefined
        return false
      }
    }
    writer.text.value = value
    writer.owner.value = id
    writer.start()
    return true
  }

  return { copy, copied, text: writer.text }
}
