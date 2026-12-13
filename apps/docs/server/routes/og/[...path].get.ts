import adapter from 'bytes:../../og/adapter.webp'
import cables from 'bytes:../../og/cables.webp'
import terminal from 'bytes:../../og/console.webp'
import display from 'bytes:../../og/display.webp'
import record from 'bytes:../../og/record.webp'
import refund from 'bytes:../../og/refund.webp'
import sampling from 'bytes:../../og/sampling.webp'
import scan from 'bytes:../../og/scan.webp'
import score from 'bytes:../../og/score.webp'
import traces from 'bytes:../../og/traces.webp'
import { splitVersionPath, type DocsVersion } from '../../../utils/docs-version'
import { panelDisplay, panelView } from '../../og/panel'
import { createOgRenderer } from '../../og/render'
import { collections } from '#nuxt-icon-server-bundle'
import light from 'bytes:../../../public/landing/fonts/geist-300.woff'
import regular from 'bytes:../../../public/landing/fonts/geist-400.woff'
import medium from 'bytes:../../../public/landing/fonts/geist-500.woff'

const render = createOgRenderer({ light, regular, medium })

const panels = { display, scan }

const featured = new Map([
  ['/learn/wide-events', record],
  ['/learn/sampling', sampling],
  ['/extend/drain-pipeline', cables],
  ['/use-cases/ai-sdk/overview', refund],
  ['/compare/opentelemetry', traces],
  ['/integrate/adapters/hybrid/otlp', traces],
  ['/integrate/overview', adapter],
  ['/cli/overview', terminal],
  ['/cli/map', score],
])

export default defineEventHandler(async (event) => {
  const file = getRouterParam(event, 'path')
  if (!file?.endsWith('.png')) throw createError({ statusCode: 404 })

  const path = `/${file.slice(0, -4)}`
  const mounted = splitVersionPath(path, useRuntimeConfig(event).public.docsVersions as DocsVersion[])
  const content = mounted ? await versionContent(mounted.version.id) : await getProdContent()
  const contentPath = mounted?.path ?? path
  const page = await content.get(contentPath)
  const { title, description, seo, navigation, icon } = page?.data ?? {}
  if (typeof title !== 'string') throw createError({ statusCode: 404 })

  const artwork = featured.get(contentPath)
  const view = panelView(contentPath)
  const image = await render({
    kind: 'docs',
    title,
    description: seo?.description || description || '',
    artwork: artwork ?? panels[view.scene],
    display: artwork ? undefined : await panelDisplay(view, navigation?.icon ?? icon, collections),
  })
  setResponseHeader(event, 'content-type', 'image/png')
  setResponseHeader(event, 'cache-control', 'public, max-age=300, s-maxage=300')
  return image
})
