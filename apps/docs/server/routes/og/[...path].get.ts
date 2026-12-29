import adapter from 'bytes:../../og/adapter.webp'
import cables from 'bytes:../../og/cables.webp'
import terminal from 'bytes:../../og/console.webp'
import display from 'bytes:../../og/display.webp'
import dock from 'bytes:../../og/dock.webp'
import record from 'bytes:../../og/record.webp'
import refund from 'bytes:../../og/refund.webp'
import sampling from 'bytes:../../og/sampling.webp'
import scan from 'bytes:../../og/scan.webp'
import score from 'bytes:../../og/score.webp'
import traces from 'bytes:../../og/traces.webp'
import { changelog } from '../../../app/utils/now'
import { createNowRenderer } from '../../og/now'
import { splitVersionPath, type DocsVersion } from '../../../utils/docs-version'
import { panelDisplay, panelView } from '../../og/panel'
import { createOgRenderer } from '../../og/render'
import { collections } from '#nuxt-icon-server-bundle'
import releases from 'bytes:../../../public/now/changelog.webp'
import affected from 'bytes:../../../public/now/affected.webp'
import doors from 'bytes:../../../public/now/doors.webp'
import clock from 'bytes:../../../public/now/now.webp'
import places from 'bytes:../../../public/now/places.webp'
import threads from 'bytes:../../../public/now/threads.webp'
import light from 'bytes:../../../public/landing/fonts/geist-300.woff'
import regular from 'bytes:../../../public/landing/fonts/geist-400.woff'
import wordmark from 'bytes:../../../app/assets/brand/evlog-dark.svg'

const render = createOgRenderer({ light, regular, wordmark })
const renderNow = createNowRenderer({ light, wordmark })

const panels = { display, scan }

// The scene a post names in `cover`.
const covers: Record<string, typeof dock> = { dock }

// The relief a post names in `figure`.
const figures: Record<string, typeof dock> = { affected, doors, places, threads }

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
  const send = (image: Buffer) => {
    setResponseHeader(event, 'content-type', 'image/png')
    setResponseHeader(event, 'cache-control', 'public, max-age=300, s-maxage=300')
    return image
  }
  const file = getRouterParam(event, 'path')
  if (!file?.endsWith('.png')) throw createError({ statusCode: 404 })

  const path = `/${file.slice(0, -4)}`
  const mounted = splitVersionPath(path, useRuntimeConfig(event).public.docsVersions as DocsVersion[])
  const content = mounted ? await versionContent(mounted.version.id) : await getProdContent()
  const contentPath = mounted?.path ?? path
  const page = await content.get(contentPath)
  const { title, description, seo, navigation, icon } = page?.data ?? (contentPath === '/now/changelog' ? { ...changelog } as Record<string, any> : {})
  if (typeof title !== 'string') throw createError({ statusCode: 404 })

  if (/^\/now(\/|$)/.test(contentPath)) {
    const artwork = covers[navigation?.cover]
    const figure = figures[navigation?.figure] ?? (contentPath === '/now/changelog' ? releases : clock)
    return send(await renderNow({ title, artwork, figure: artwork ? undefined : figure }))
  }

  const artwork = featured.get(contentPath)
  const view = panelView(contentPath)
  return send(await render({
    kind: 'docs',
    title,
    description: seo?.description || description || '',
    artwork: artwork ?? panels[view.scene],
    display: artwork ? undefined : await panelDisplay(view, navigation?.icon ?? icon, collections),
  }))
})
