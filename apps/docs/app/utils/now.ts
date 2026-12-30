import type { NavigationItem } from 'comark-content'

export interface NowPost {
  path: string
  title: string
  description: string
  /** The day it was published, `YYYY-MM-DD`. */
  date: string
  /** A film in `public/now`, shown on the post and its card. */
  cover?: string
  /** A relief in `public/now`, for a post without a film. */
  figure?: string
  /** What the film or the relief shows. */
  alt: string
}

const NOW = '/now'

export const changelog = {
  title: 'Changelog',
  description: 'Every evlog release: new features, fixes, breaking changes and faster paths, each with the pull request behind it.',
}

/** The docs' own tree: the sidebar, the previous and next links and the 404 page do not list posts. */
export function withoutNow(navigation: NavigationItem[]) {
  return navigation.filter(item => item.path !== NOW)
}

/** Every post, newest first. */
export function nowPosts(navigation: NavigationItem[]): NowPost[] {
  const posts = navigation.find(item => item.path === NOW)?.children ?? []
  return posts
    .filter(item => item.path !== NOW)
    .map(({ path, title, description, date, cover, figure, alt }) => ({ path, title, description, date, cover, figure, alt }) as NowPost)
    .sort((a, b) => b.date.localeCompare(a.date))
}

/** Keeps "evlog 3" on one line where the title is set large. */
export function headline(title: string) {
  return title.replace(/evlog (?=\d)/g, 'evlog\u00a0')
}

const dayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export function formatDay(date: string) {
  return dayFormat.format(new Date(date))
}
