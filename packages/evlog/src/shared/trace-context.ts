/** W3C Trace Context 16-byte trace ID (32 hex characters). */
export const TRACE_ID_PATTERN = /^[\da-f]{32}$/i

/** W3C Trace Context 8-byte span ID (16 hex characters). */
export const SPAN_ID_PATTERN = /^[\da-f]{16}$/i

/**
 * Validate and normalize a W3C trace context ID (trace ID or span ID) to
 * OTLP's lowercase hex form, returning `undefined` when malformed or all zeros.
 */
export function toTraceContextId(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== 'string' || !pattern.test(value) || /^0+$/.test(value)) return undefined
  return value.toLowerCase()
}
