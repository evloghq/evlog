export const TRACE_ID_PATTERN = /^[\da-f]{32}$/i
export const SPAN_ID_PATTERN = /^[\da-f]{16}$/i

/** A W3C trace context id in OTLP's lowercase hex form, or `undefined` when malformed or all zeros. */
export function toTraceContextId(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== 'string' || !pattern.test(value) || /^0+$/.test(value)) return undefined
  return value.toLowerCase()
}
