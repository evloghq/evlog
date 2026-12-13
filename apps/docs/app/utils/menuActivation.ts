// Vue replays an interaction when hydration starts. The async menu may still be downloading
// then, so remember the activation until Nuxt reports that the trigger is mounted.
export function menuActivation() {
  let ready = false
  let pending: HTMLButtonElement | null = null

  function cancel() {
    pending = null
  }

  function activate(event: MouseEvent | KeyboardEvent) {
    if (ready || event.defaultPrevented || event.ctrlKey) return
    const button = (event.target as Element).closest<HTMLButtonElement>('button[aria-haspopup]')
    if (!button) return
    if ('key' in event) {
      if (event.key === 'Escape') return cancel()
      const up = event.key === 'ArrowUp' && button.getAttribute('aria-haspopup') === 'listbox'
      if (event.key !== 'ArrowDown' && !up) return
      event.preventDefault()
    }
    pending = button
  }

  return {
    events: { click: activate, keydown: activate, focusout: cancel },
    hydrated() {
      ready = true
      pending?.click()
      pending = null
    },
  }
}
