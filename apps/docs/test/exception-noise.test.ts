import { describe, expect, it } from 'vitest'
import { isUnactionableException } from '../app/utils/exception-noise'

function exception(value: string, type = 'Error', filename?: string) {
  return {
    $exception_list: [
      {
        type,
        value,
        ...(filename ? { stacktrace: { frames: [{ filename }] } } : {}),
      }
    ],
  }
}

describe('isUnactionableException', () => {
  it.each([
    ['ResizeObserver loop completed with undelivered notifications.'],
    ['ResizeObserver loop limit exceeded'],
    ['Script error.'],
    ['Script error'],
  ])('drops the browser notice %j', (value) => {
    expect(isUnactionableException(exception(value))).toBe(true)
  })

  it('drops errors thrown from an extension frame or naming an extension API', () => {
    expect(isUnactionableException(exception('x is undefined', 'TypeError', 'chrome-extension://abc/content.js'))).toBe(true)
    expect(isUnactionableException(exception('Cannot read chrome.runtime of undefined', 'TypeError'))).toBe(true)
  })

  it.each([
    ['ResizeObserver is not defined', 'ReferenceError'],
    ['Failed to load Script error.js', 'Error'],
    ['Cannot read properties of undefined (reading \'id\')', 'TypeError'],
  ])('keeps the site error %j', (value, type) => {
    expect(isUnactionableException(exception(value, type, 'https://www.evlog.dev/_nuxt/app.js'))).toBe(false)
  })

  it('keeps a notice followed by diagnostic text', () => {
    expect(isUnactionableException(exception('ResizeObserver loop limit exceeded while rendering chart'))).toBe(false)
  })

  it('keeps an actionable error whose cause is a browser notice', () => {
    expect(isUnactionableException({
      $exception_list: [
        { type: 'Error', value: 'Render failed' },
        { type: 'Error', value: 'Script error.' },
      ],
    })).toBe(false)
  })

  it('keeps events without an exception list', () => {
    expect(isUnactionableException({})).toBe(false)
    expect(isUnactionableException(undefined)).toBe(false)
  })
})
