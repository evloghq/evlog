import { bindStreamingResponseLifecycle, shouldDeferEmitForResponse } from './streamResponse'

type WaitUntil = (promise: Promise<unknown>) => void

/**
 * Run `finish` for a unit of work that returned `response`. A streaming body
 * defers `finish` until it completes, fails, or is cancelled; `finish` then
 * receives the `waitUntil` its drains must register with.
 */
export async function finishWithResponse(
  response: Response,
  status: number,
  waitUntil: WaitUntil | undefined,
  finish: (opts: { status?: number, error?: Error }, drainWaitUntil?: WaitUntil) => Promise<unknown>,
): Promise<Response> {
  if (!shouldDeferEmitForResponse(response)) {
    await finish({ status })
    return response
  }

  if (!waitUntil) {
    return bindStreamingResponseLifecycle(response, async (meta) => {
      await finish({ status: meta.status ?? status, error: meta.error })
    })
  }

  // Hosts like Next's `after()` only accept `waitUntil` while the handler is in
  // scope, so the stream's lifetime is registered now and its drains join it later.
  const drains: Array<Promise<unknown>> = []
  let markFinished!: () => void
  const finished = new Promise<void>((resolve) => {
    markFinished = resolve
  })
  waitUntil(finished.then(() => Promise.allSettled(drains)))

  return bindStreamingResponseLifecycle(response, async (meta) => {
    try {
      await finish({ status: meta.status ?? status, error: meta.error }, (promise) => {
        drains.push(promise)
      })
    } finally {
      markFinished()
    }
  })
}
