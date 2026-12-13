import type { WideEvent } from 'evlog'
import { createGeoEnricher, createRequestSizeEnricher, createTraceContextEnricher, createUserAgentEnricher, type GeoInfo, type RequestSizeInfo, type TraceContextInfo, type UserAgentInfo } from 'evlog/enrichers'

export const headerExamples = {
  Desktop: {
    'user-agent': 'Mozilla/5.0 (Mac OS X 14_4) Chrome/120.0',
    'x-vercel-ip-country': 'FR',
    'content-length': '1248',
    'traceparent': '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  },
  Mobile: {
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile Safari/604.1',
    'x-vercel-ip-country': 'JP',
    'content-length': '384',
    'traceparent': '00-aeab8424d0b9f7a94b118326c756b3dd-55ce842089da5272-01',
  },
  Crawler: {
    'user-agent': 'ExampleBot/1.0',
    'x-vercel-ip-country': '',
    'content-length': '0',
    'traceparent': '',
  },
}

export const headerEnrichers = [
  { header: 'user-agent', name: 'createUserAgentEnricher', enrich: createUserAgentEnricher() },
  { header: 'x-vercel-ip-country', name: 'createGeoEnricher', enrich: createGeoEnricher() },
  { header: 'content-length', name: 'createRequestSizeEnricher', enrich: createRequestSizeEnricher() },
  { header: 'traceparent', name: 'createTraceContextEnricher', enrich: createTraceContextEnricher() },
] as const

export function enrichHeaders(input: typeof headerExamples.Desktop, disabled?: ReadonlySet<keyof typeof input>) {
  const headers = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== ''))
  const event: WideEvent & { userAgent?: UserAgentInfo, geo?: GeoInfo, requestSize?: RequestSizeInfo, traceContext?: TraceContextInfo } = {
    timestamp: '2026-01-15T10:30:00.000Z',
    level: 'info',
    service: 'my-app',
    environment: 'development',
    method: 'POST',
    path: '/api/checkout',
    status: 200,
  }
  for (const { header, enrich } of headerEnrichers) {
    if (!disabled?.has(header)) enrich({ event, headers })
  }
  const fields = {
    'x-vercel-ip-country': { key: 'geo.country', value: event.geo?.country },
    'user-agent': { key: 'userAgent.device.type', value: event.userAgent?.device?.type },
    'content-length': { key: 'requestSize.requestBytes', value: event.requestSize?.requestBytes },
    'traceparent': { key: 'traceContext.traceId', value: event.traceContext?.traceId },
  }
  return { event, fields }
}
