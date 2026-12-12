import { describe, expect, it, vi } from 'vitest'
import { menuActivation } from '../app/utils/menuActivation'

describe('a menu still downloading on first interaction', () => {
  it('opens once even when Vue replays the click before the menu mounts', () => {
    const menu = menuActivation()
    const click = vi.fn()
    const event = { target: { closest: () => ({ click }) } } as MouseEvent
    menu.events.click(event)
    menu.events.click(event)
    expect(click).not.toHaveBeenCalled()
    menu.hydrated()
    expect(click).toHaveBeenCalledOnce()
  })

  it('does not steal focus back if the reader tabs away while loading', () => {
    const menu = menuActivation()
    const click = vi.fn()
    const event = { key: 'ArrowDown', target: { closest: () => ({ click }) }, preventDefault: vi.fn() } as KeyboardEvent
    menu.events.keydown(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    menu.events.focusout()
    menu.hydrated()
    expect(click).not.toHaveBeenCalled()
  })
})
