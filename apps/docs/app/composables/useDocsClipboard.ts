import { createSharedComposable, useClipboard } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

// VueUse watches two browser permissions per clipboard. Share those listeners,
// but show feedback only on the button that wrote to the clipboard.
const useWriter = createSharedComposable(() => ({ ...useClipboard(), owner: shallowRef<symbol>() }))

export function useDocsClipboard() {
  const writer = useWriter()
  const id = Symbol()
  const copied = computed(() => writer.owner.value === id && writer.copied.value)

  async function copy(value: string) {
    await writer.copy(value)
    writer.owner.value = id
  }

  return { copy, copied, text: writer.text }
}
