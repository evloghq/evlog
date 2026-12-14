import type { CaptureResult } from 'posthog-js'

/**
 * Uncaught errors from browser extensions surface through `capture_exceptions`
 * even though the site does not own that injected code. A stack frame served
 * over one of these schemes is one tell; an extension-only API named in the
 * message is the other, and the only one when the error carries no frames.
 */
const EXTENSION_FRAME_SCHEMES = ['chrome-extension://', 'moz-extension://', 'safari-web-extension://']
const EXTENSION_API_MARKERS = ['runtime.sendMessage', 'chrome.runtime', 'browser.runtime']

/**
 * Messages the browser raises without anything to act on. A ResizeObserver
 * loop notification means the browser deferred a resize to the next frame,
 * and nothing failed. "Script error." is a cross-origin error with its message
 * and stack stripped by the browser.
 */
const UNACTIONABLE_MESSAGES = [
  /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/,
  /^Script error\.?$/,
]

/** Whether a `$exception` event comes from code the site does not own or carries nothing to debug. */
export function isUnactionableException(properties: CaptureResult['properties']): boolean {
  const exceptions = properties?.$exception_list
  if (!Array.isArray(exceptions)) return false

  return exceptions.some((exception) => {
    const frames = exception?.stacktrace?.frames
    if (Array.isArray(frames) && frames.some((frame) => EXTENSION_FRAME_SCHEMES.some((scheme) => frame?.filename?.startsWith(scheme)))) {
      return true
    }
    const value = String(exception?.value ?? '')
    if (UNACTIONABLE_MESSAGES.some((pattern) => pattern.test(value))) return true
    const message = `${exception?.type ?? ''} ${value}`
    return EXTENSION_API_MARKERS.some((marker) => message.includes(marker))
  })
}
