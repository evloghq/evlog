import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { pageText } from './check.mjs'

const execFileAsync = promisify(execFile)

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN
const githubHeaders = token ? { authorization: `Bearer ${token}` } : {}

function memo(fn) {
  const cache = new Map()
  return (...args) => {
    const key = args.join('\0')
    if (!cache.has(key)) cache.set(key, fn(...args))
    return cache.get(key)
  }
}

async function text(url, headers = {}) {
  const response = await fetch(url, { headers, redirect: 'follow' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}

async function github(path) {
  const body = await text(`https://api.github.com/repos/${path}`, { ...githubHeaders, accept: 'application/vnd.github+json' })
  return body === null ? null : JSON.parse(body)
}

const packument = memo(async pkg => JSON.parse(await text(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`)))

/**
 * Highest version of a package the workspace lockfile resolves, or null when no
 * importer installs it: the pin for code that follows a library evlog depends on.
 */
export const locked = memo((pkg) => {
  const lockfile = readFileSync(resolve(import.meta.dirname, '../../../pnpm-lock.yaml'), 'utf8')
  const name = pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const versions = [...lockfile.matchAll(new RegExp(`^ {2}'?${name}@(\\d[^(:'\\s]*)`, 'gm'))].map(m => m[1])
  return versions.sort(compareVersions).at(-1) ?? null
})

export function compareVersions(a, b) {
  const parts = v => v.split(/[.-]/).map(p => Number.isNaN(Number(p)) ? p : Number(p))
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    if (x[i] === undefined) return 1
    if (y[i] === undefined) return -1
    return typeof x[i] === typeof y[i] ? (x[i] < y[i] ? -1 : 1) : (typeof x[i] === 'number' ? 1 : -1)
  }
  return 0
}

/** GitHub `owner/repo` and latest version of an npm package. */
export const npm = memo(async (pkg) => {
  const data = await packument(pkg)
  const url = typeof data.repository === 'string' ? data.repository : data.repository?.url ?? ''
  // npm accepts `owner/repo` and `github:owner/repo` shorthands for GitHub.
  const repo = url.match(/github\.com[/:]([^/]+\/[^/#]+?)(?:\.git)?(?:[#/]|$)/)?.[1] ?? url.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/)?.[1]
  return { repo: repo ?? null, latest: data['dist-tags'].latest }
})

/** Tag names of a GitHub repository, read over the git protocol, which the REST API rate limit does not count. */
const tags = memo(async (repo) => {
  const { stdout } = await execFileAsync('git', ['ls-remote', '--tags', '--refs', `https://github.com/${repo}.git`], { maxBuffer: 64 << 20 })
  return new Set(stdout.split('\n').map(line => line.split('refs/tags/')[1]).filter(Boolean))
})

/**
 * Git ref a published version was built from: the `gitHead` npm recorded, else
 * the first tag that exists among the conventions clients use.
 */
export const ref = memo(async (pkg, version) => {
  const gitHead = (await packument(pkg)).versions?.[version]?.gitHead
  if (gitHead) return gitHead
  const { repo } = await npm(pkg)
  const existing = await tags(repo)
  const tag = [version, `v${version}`, `${pkg}@${version}`, `${pkg.split('/').at(-1)}-${version}`].find(t => existing.has(t))
  if (!tag) throw new Error(`${pkg}@${version}: no gitHead and no matching tag in ${repo}; use a package/ path`)
  return tag
})

export const published = memo((pkg, version, path) => text(`https://cdn.jsdelivr.net/npm/${pkg}@${version}/${path}`))

export const file = memo((repo, gitRef, path) => text(`https://raw.githubusercontent.com/${repo}/${gitRef}/${path}`, githubHeaders))

/** New path of a file git recorded as renamed between two refs. Reads the first 300 changed files only. */
export const rename = memo(async (repo, from, to, path) => {
  const comparison = await github(`${repo}/compare/${from}...${to}`)
  return comparison?.files?.find(f => f.status === 'renamed' && f.previous_filename === path)?.filename ?? null
})

export const doc = memo(async (url) => {
  const html = await text(url).catch(() => null)
  return html === null ? null : pageText(html)
})
