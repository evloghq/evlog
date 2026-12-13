import adapter from 'bytes:../../og/adapter.webp'
import terminal from 'bytes:../../og/console.webp'
import panel from 'bytes:../../og/panel.webp'
import record from 'bytes:../../og/record.webp'
import traces from 'bytes:../../og/traces.webp'
import { splitVersionPath, type DocsVersion } from '../../../utils/docs-version'
import { panelDisplay } from '../../og/panel'
import { createOgRenderer } from '../../og/render'
import { collections } from '#nuxt-icon-server-bundle'
import light from 'bytes:../../../public/landing/fonts/geist-300.woff'
import regular from 'bytes:../../../public/landing/fonts/geist-400.woff'
import medium from 'bytes:../../../public/landing/fonts/geist-500.woff'

const render = createOgRenderer({ light, regular, medium })

const featured = new Map([
  ['/learn/wide-events', record],
  ['/compare/opentelemetry', traces],
  ['/integrate/adapters/hybrid/otlp', traces],
  ['/integrate/overview', adapter],
  ['/cli/overview', terminal],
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
  const image = await render({
    kind: 'docs',
    title,
    description: seo?.description || description || '',
    artwork: artwork ?? panel,
    display: artwork ? undefined : await panelDisplay(navigation?.icon ?? icon, collections),
  })
  setResponseHeader(event, 'content-type', 'image/png')
  setResponseHeader(event, 'cache-control', 'public, max-age=300, s-maxage=300')
  return image
})
